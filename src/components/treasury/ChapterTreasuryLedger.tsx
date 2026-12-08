import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { useConfirm } from '../../context/ConfirmContext';
import type { ChapterFundEntry, ChapterTreasurySummary } from '../../types/nhs';
import { Coins, Trash2, X, ArrowRightLeft, TrendingUp, TrendingDown } from 'lucide-react';
import { StudioHeader, StatusPill, EmptyCanvas } from '../ui/StudioPrimitives';

const ACADEMIC_YEARS = ['2024-2025', '2025-2026', '2026-2027', '2027-2028', '2028-2029'];

export const ChapterTreasuryLedger: React.FC = () => {
  const { isLeadership } = useAuth();
  const { confirm, alert } = useConfirm();
  const canManage = isLeadership;

  const [availableYears, setAvailableYears] = useState<string[]>(ACADEMIC_YEARS);
  const [selectedYear, setSelectedYear] = useState('2025-2026');
  const [customStartYear, setCustomStartYear] = useState('');
  const [entries, setEntries] = useState<ChapterFundEntry[]>([]);
  const [yearlySummary, setYearlySummary] = useState<ChapterTreasurySummary>({
    id: '2025-2026',
    total_funds: 23000,
    total_income: 0,
    as_of_date: 'April 28, 2026',
  });
  const [loading, setLoading] = useState(true);

  // Add Entry Modal (Expense or Income)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [entryType, setEntryType] = useState<'expense' | 'income'>('expense');
  const [transDate, setTransDate] = useState('Apr 2026');
  const [projectName, setProjectName] = useState('');
  const [who, setWho] = useState('');
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState<string>('');
  const [saving, setSaving] = useState(false);

  // Edit Baseline Modal
  const [isBaselineOpen, setIsBaselineOpen] = useState(false);
  const [baseTotalFunds, setBaseTotalFunds] = useState('23000');
  const [baseAsOfDate, setBaseAsOfDate] = useState('April 28, 2026');

  const loadTreasuryData = async (year: string) => {
    setLoading(true);
    try {
      // 1. Load Yearly Baseline
      const { data: sumData } = await supabase
        .from('chapter_yearly_treasury')
        .select('*')
        .eq('academic_year', year)
        .maybeSingle();

      if (sumData) {
        setYearlySummary({
          id: sumData.academic_year,
          total_funds: Number(sumData.starting_funds),
          total_income: 0,
          as_of_date: sumData.as_of_date,
        });
        setBaseTotalFunds(String(sumData.starting_funds));
        setBaseAsOfDate(sumData.as_of_date);
      } else {
        // Default rollover baseline
        setYearlySummary({
          id: year,
          total_funds: 21600,
          total_income: 0,
          as_of_date: `Academic Year ${year}`,
        });
        setBaseTotalFunds('21600');
        setBaseAsOfDate(`Academic Year ${year}`);
      }

      // 2. Load Ledger Entries for this Academic Year
      const { data: entData, error } = await supabase
        .from('chapter_funds')
        .select('*')
        .eq('academic_year', year)
        .order('created_at', { ascending: true });

      if (error) throw error;
      setEntries((entData as ChapterFundEntry[]) || []);
    } catch (err) {
      console.error('Failed to load treasury data for year:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const fetchYears = async () => {
      try {
        const { data } = await supabase.from('semesters').select('academic_year, is_active');
        if (data) {
          const active = data.find((d: any) => d.is_active);
          if (active?.academic_year) {
            setSelectedYear(active.academic_year);
          }
          const list = Array.from(new Set([...ACADEMIC_YEARS, ...data.map((d: any) => d.academic_year).filter(Boolean)]));
          list.sort();
          setAvailableYears(list);
        }
      } catch (e) {
        console.error('Error fetching academic years:', e);
      }
    };
    fetchYears();
  }, []);

  useEffect(() => {
    loadTreasuryData(selectedYear);
  }, [selectedYear]);

  // Compute calculated metrics
  const expenseEntries = entries.filter((e: any) => e.entry_type !== 'income');
  const incomeEntries = entries.filter((e: any) => e.entry_type === 'income');

  const totalExpensesRecorded = expenseEntries.reduce((acc, curr) => acc + Number(curr.amount_taken_out || 0), 0);
  const totalReimbursedCosts = expenseEntries
    .filter((e) => e.reimbursed === 'YES')
    .reduce((acc, curr) => acc + Number(curr.amount_taken_out || 0), 0);

  const totalDynamicIncome = incomeEntries.reduce((acc, curr) => acc + Number(curr.amount_taken_out || 0), 0) + Number(yearlySummary.total_income || 0);

  // Logical continuation: Final Balance = Total Funds - Reimbursed Costs + Total Income
  const finalBalance = Number(yearlySummary.total_funds) - totalReimbursedCosts + totalDynamicIncome;

  // Toggle Reimbursed Status In-Table
  const handleToggleReimbursed = async (entry: ChapterFundEntry) => {
    if (!canManage) return;
    const newStatus = entry.reimbursed === 'YES' ? 'NO' : 'YES';

    // Optimistic update
    setEntries((prev) =>
      prev.map((e) => (e.id === entry.id ? { ...e, reimbursed: newStatus } : e))
    );

    try {
      const { error } = await supabase
        .from('chapter_funds')
        .update({ reimbursed: newStatus })
        .eq('id', entry.id);
      if (error) throw error;
    } catch (err) {
      console.error('Failed toggling reimbursed status:', err);
      // Revert on error
      loadTreasuryData(selectedYear);
    }
  };

  const handleOpenAddModal = (type: 'expense' | 'income') => {
    setEntryType(type);
    setTransDate('Apr 2026');
    setProjectName('');
    setWho('');
    setReason('');
    setAmount('');
    setIsModalOpen(true);
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      await alert({
        title: 'Invalid Amount',
        message: 'Please enter a valid positive numeric amount.',
        variant: 'warning',
      });
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.from('chapter_funds').insert({
        academic_year: selectedYear,
        entry_type: entryType,
        transaction_date: transDate.trim(),
        project_name: projectName.trim(),
        who: who.trim(),
        reimbursed: 'NO', // Default to NO, toggled in table
        reason: reason.trim(),
        amount_taken_out: numAmount,
      });

      if (error) throw error;

      setIsModalOpen(false);
      await loadTreasuryData(selectedYear);
    } catch (err: any) {
      console.error('Failed saving entry:', err);
      await alert({
        title: 'Save Failed',
        message: err.message || 'Failed to save record.',
        variant: 'danger',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEntry = async (id: string, name: string) => {
    const confirmed = await confirm({
      title: 'Delete Funding Line',
      message: `Are you sure you want to delete the financial line for "${name}"?`,
      confirmText: 'Delete Line',
      variant: 'danger',
    });
    if (!confirmed) return;
    try {
      const { error } = await supabase.from('chapter_funds').delete().eq('id', id);
      if (error) throw error;
      await loadTreasuryData(selectedYear);
    } catch (err: any) {
      await alert({
        title: 'Delete Failed',
        message: err.message || 'Failed to delete record.',
        variant: 'danger',
      });
    }
  };

  const handleSaveBaseline = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { error } = await supabase.from('chapter_yearly_treasury').upsert({
        academic_year: selectedYear,
        starting_funds: parseFloat(baseTotalFunds) || 0,
        as_of_date: baseAsOfDate.trim(),
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      setIsBaselineOpen(false);
      await loadTreasuryData(selectedYear);
    } catch (err: any) {
      await alert({
        title: 'Baseline Update Failed',
        message: err.message || 'Failed to update treasury baseline.',
        variant: 'danger',
      });
    } finally {
      setSaving(false);
    }
  };

  const totalFlow = Math.max(1, Number(yearlySummary.total_funds || 0) + totalDynamicIncome);
  const ratioExpensePct = Math.min(100, Math.round((totalReimbursedCosts / totalFlow) * 100));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.4rem', paddingBottom: '2.5rem' }}>
      <StudioHeader
        eyebrow="Chapter Treasury & Ledger"
        title="Project Funding & Reimbursements"
        subtitle="Multi-year chapter balance tracking, revenue logs, and one-click reimbursement reconciliation."
        actions={
          canManage ? (
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="studio-btn-secondary"
                style={{ fontSize: '0.82rem' }}
                onClick={() => setIsBaselineOpen(true)}
              >
                Edit Baseline Funds
              </button>
              <button
                type="button"
                className="studio-btn-secondary"
                style={{
                  fontSize: '0.82rem',
                  color: 'var(--sig-emerald-text)',
                  borderColor: 'var(--sig-emerald-border)',
                }}
                onClick={() => handleOpenAddModal('income')}
              >
                <TrendingUp size={14} /> Record Income
              </button>
              <button
                type="button"
                className="studio-btn-primary"
                style={{ fontSize: '0.82rem' }}
                onClick={() => handleOpenAddModal('expense')}
              >
                <TrendingDown size={14} /> Record Expense
              </button>
            </div>
          ) : undefined
        }
      />

      {/* Hero Treasury Balance Card */}
      <div
        className="studio-card"
        style={{
          padding: '1.5rem 1.75rem',
          boxShadow: 'var(--shadow-card)',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1.5rem' }}>
          {/* Academic Year Pill Switcher + Custom Year */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', flex: '1 1 320px' }}>
            <div className="studio-label">Academic Year Timeline</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
              {availableYears.map((yr) => {
                const active = selectedYear === yr;
                return (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setSelectedYear(yr)}
                    className="font-mono"
                    style={{
                      padding: '0.42rem 0.85rem',
                      borderRadius: '9999px',
                      border: '1px solid',
                      borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-well)',
                      color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      transition: 'all 0.14s ease',
                    }}
                  >
                    {yr}
                  </button>
                );
              })}
              <input
                type="number"
                className="studio-input font-mono"
                placeholder="Custom year (e.g. 2029)"
                value={customStartYear}
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomStartYear(val);
                  const yr = parseInt(val, 10);
                  if (!isNaN(yr) && yr >= 1900) {
                    const targetYear = `${yr}-${yr + 1}`;
                    if (!availableYears.includes(targetYear)) {
                      setAvailableYears((prev) => Array.from(new Set([...prev, targetYear])).sort());
                    }
                    setSelectedYear(targetYear);
                  }
                }}
                style={{ width: '165px', padding: '0.38rem 0.7rem', fontSize: '0.76rem' }}
              />
            </div>
          </div>

          {/* Big Tabular Mono Final Balance */}
          <div style={{ textAlign: 'right' }}>
            <div className="studio-label">Balance as of {yearlySummary.as_of_date}</div>
            <div
              className="font-mono tabular-nums"
              style={{
                fontSize: 'clamp(1.85rem, 3.2vw, 2.55rem)',
                fontWeight: 800,
                color: 'var(--text-primary)',
                letterSpacing: '-0.03em',
                lineHeight: 1.1,
                marginTop: '0.25rem',
              }}
            >
              {finalBalance.toLocaleString()} <span style={{ fontSize: '1.1rem', color: 'var(--accent-text)' }}>DHS</span>
            </div>
            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
              Sequential fund continuation for {selectedYear}
            </div>
          </div>
        </div>

        {/* Income vs Reimbursed Ratio Meter + 3 Mini Metrics */}
        <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
            <span>Budget Utilization Ratio (Reimbursed Expenses vs Available Capital)</span>
            <span className="font-mono tabular-nums" style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{ratioExpensePct}% Utilized</span>
          </div>
          <div style={{ height: '8px', borderRadius: '9999px', backgroundColor: 'var(--bg-well)', overflow: 'hidden', border: '1px solid var(--border-subtle)' }}>
            <div
              style={{
                height: '100%',
                width: `${ratioExpensePct}%`,
                borderRadius: '9999px',
                backgroundColor: 'var(--accent)',
                transition: 'width 0.35s ease',
              }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem', marginTop: '0.25rem' }}>
            <div className="studio-well" style={{ padding: '0.8rem 1rem' }}>
              <div className="studio-label">Baseline Funds</div>
              <div className="font-mono tabular-nums" style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '0.2rem' }}>
                {Number(yearlySummary.total_funds).toLocaleString()} DHS
              </div>
            </div>
            <div className="studio-well" style={{ padding: '0.8rem 1rem' }}>
              <div className="studio-label">Recorded Income</div>
              <div className="font-mono tabular-nums" style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--sig-emerald-text)', marginTop: '0.2rem' }}>
                +{totalDynamicIncome.toLocaleString()} DHS
              </div>
            </div>
            <div className="studio-well" style={{ padding: '0.8rem 1rem' }}>
              <div className="studio-label">Reimbursed Costs</div>
              <div className="font-mono tabular-nums" style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--sig-rose-text)', marginTop: '0.2rem' }}>
                {totalReimbursedCosts > 0 ? `-${totalReimbursedCosts.toLocaleString()} DHS` : '0 DHS'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Financial Ledger Table */}
      <div className="studio-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="studio-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Project / Source</th>
                <th>Payee / Organizer</th>
                <th style={{ textAlign: 'center' }}>Reimbursed?</th>
                <th>Reason / Details</th>
                <th style={{ textAlign: 'right' }}>Amount (DHS)</th>
                {canManage && <th style={{ textAlign: 'center' }}>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={canManage ? 7 : 6} style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                    Loading financial ledger for {selectedYear}...
                  </td>
                </tr>
              ) : entries.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 7 : 6} style={{ padding: '2rem' }}>
                    <EmptyCanvas
                      icon={<Coins size={24} />}
                      title={`No entries in ${selectedYear}`}
                      description="No expenses or income entries recorded for this academic year."
                    />
                  </td>
                </tr>
              ) : (
                entries.map((entry: any) => {
                  const isIncome = entry.entry_type === 'income';
                  return (
                    <tr
                      key={entry.id}
                      style={{
                        backgroundColor: isIncome ? 'var(--sig-emerald-bg)' : undefined,
                      }}
                    >
                      <td className="font-mono" style={{ fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', fontSize: '0.8rem' }}>
                        {entry.transaction_date}
                      </td>
                      <td style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <span>{entry.project_name}</span>
                          {isIncome && <StatusPill tone="emerald">INCOME</StatusPill>}
                        </div>
                      </td>
                      <td style={{ color: 'var(--text-secondary)', fontSize: '0.84rem' }}>{entry.who}</td>

                      <td style={{ textAlign: 'center' }}>
                        {isIncome ? (
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>—</span>
                        ) : canManage ? (
                          <button
                            type="button"
                            onClick={() => handleToggleReimbursed(entry)}
                            title="Click to toggle reimbursement status"
                            style={{
                              padding: '0.28rem 0.72rem',
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              borderRadius: '9999px',
                              border: '1px solid',
                              borderColor:
                                entry.reimbursed === 'YES'
                                  ? 'var(--sig-emerald-border)'
                                  : 'var(--border-strong)',
                              backgroundColor:
                                entry.reimbursed === 'YES' ? 'var(--sig-emerald-bg)' : 'var(--bg-well)',
                              color: entry.reimbursed === 'YES' ? 'var(--sig-emerald-text)' : 'var(--text-muted)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              transition: 'all 0.14s ease',
                            }}
                          >
                            {entry.reimbursed} <ArrowRightLeft size={10} />
                          </button>
                        ) : (
                          <StatusPill tone={entry.reimbursed === 'YES' ? 'emerald' : 'neutral'}>
                            {entry.reimbursed}
                          </StatusPill>
                        )}
                      </td>

                      <td style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>{entry.reason}</td>
                      <td
                        className="font-mono tabular-nums"
                        style={{
                          textAlign: 'right',
                          fontWeight: 700,
                          fontSize: '0.92rem',
                          color: isIncome ? 'var(--sig-emerald-text)' : 'var(--text-primary)',
                        }}
                      >
                        {isIncome ? `+${Number(entry.amount_taken_out).toLocaleString()}` : Number(entry.amount_taken_out).toLocaleString()}
                      </td>
                      {canManage && (
                        <td style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            className="studio-btn-danger"
                            style={{ padding: '0.28rem 0.55rem' }}
                            title="Delete line"
                            onClick={() => handleDeleteEntry(entry.id, entry.project_name)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot>
              <tr style={{ backgroundColor: 'var(--bg-well)', borderTop: '1px solid var(--border-strong)', fontWeight: 700 }}>
                <td colSpan={5} style={{ textAlign: 'right', padding: '0.9rem 1rem', textTransform: 'uppercase', fontSize: '0.78rem', letterSpacing: '0.06em', color: 'var(--text-secondary)' }}>
                  Total Expenses Recorded ({selectedYear})
                </td>
                <td className="font-mono tabular-nums" style={{ textAlign: 'right', padding: '0.9rem 1rem', fontSize: '1rem', color: 'var(--text-primary)' }}>
                  {totalExpensesRecorded.toLocaleString()} DHS
                </td>
                {canManage && <td />}
              </tr>
            </tfoot>
          </table>
        </div>

        <div style={{ padding: '0.8rem 1.1rem', borderTop: '1px solid var(--border-subtle)', fontSize: '0.76rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
          *Permission granted from all leadership members and supervisors
        </div>
      </div>

      {/* Summary & Pending Payouts Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
          gap: '1.35rem',
          alignItems: 'start',
        }}
      >
        <div className="studio-card" style={{ padding: 0, overflow: 'hidden' }}>
          <table className="studio-table" style={{ fontSize: '0.86rem' }}>
            <thead>
              <tr>
                <th>Summary ({selectedYear})</th>
                <th style={{ textAlign: 'right' }}>Amount (DHS)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ color: 'var(--text-primary)', fontWeight: 600 }}>Total Funds (Baseline)</td>
                <td className="font-mono tabular-nums" style={{ textAlign: 'right', fontWeight: 700, color: 'var(--text-primary)' }}>
                  {Number(yearlySummary.total_funds).toLocaleString()}
                </td>
              </tr>
              <tr>
                <td style={{ color: 'var(--text-primary)', fontWeight: 600 }}>Costs (Reimbursed)</td>
                <td className="font-mono tabular-nums" style={{ textAlign: 'right', fontWeight: 700, color: 'var(--sig-rose-text)' }}>
                  {totalReimbursedCosts > 0 ? `-${totalReimbursedCosts.toLocaleString()}` : '0'}
                </td>
              </tr>
              <tr>
                <td style={{ color: 'var(--text-primary)', fontWeight: 600 }}>Total Income</td>
                <td className="font-mono tabular-nums" style={{ textAlign: 'right', fontWeight: 700, color: 'var(--sig-emerald-text)' }}>
                  +{totalDynamicIncome.toLocaleString()}
                </td>
              </tr>
              <tr style={{ backgroundColor: 'var(--accent-soft)', borderTop: '1px solid var(--accent-border)' }}>
                <td style={{ padding: '0.95rem 1rem', fontWeight: 800, color: 'var(--text-primary)', fontSize: '0.96rem' }}>
                  Final Balance
                </td>
                <td className="font-mono tabular-nums" style={{ padding: '0.95rem 1rem', textAlign: 'right', fontWeight: 800, color: 'var(--accent-text)', fontSize: '1.1rem' }}>
                  {finalBalance.toLocaleString()} DHS
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div className="studio-card" style={{ padding: '1.35rem', lineHeight: 1.6 }}>
            <h3 className="font-display" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 0.5rem' }}>
              Academic Year Continuation Guidelines
            </h3>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 0.7rem' }}>
              The <strong>Final Balance</strong> of each academic year rolls forward into the starting baseline of the next year.
            </p>
            <ul style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', paddingLeft: '1.25rem', margin: 0 }}>
              <li>Clicking <strong>NO / YES</strong> toggles whether the expenditure has been officially reimbursed.</li>
              <li>Only expenses marked <strong>YES</strong> are subtracted from the chapter&apos;s master funds.</li>
              <li>Revenues recorded as <strong>Income</strong> augment chapter funds directly.</li>
            </ul>
          </div>

          {expenseEntries.filter((e) => e.reimbursed === 'NO').length > 0 && (
            <div
              className="studio-card"
              style={{
                backgroundColor: 'var(--sig-amber-bg)',
                borderColor: 'var(--sig-amber-border)',
                padding: '1.1rem 1.25rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.7rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                <div className="studio-label" style={{ color: 'var(--text-primary)' }}>
                  Pending Reimbursement Queue ({expenseEntries.filter((e) => e.reimbursed === 'NO').length})
                </div>
                <span className="font-mono tabular-nums" style={{ fontSize: '0.76rem', color: 'var(--sig-amber-text)', fontWeight: 700 }}>
                  Awaiting Payout:{' '}
                  {expenseEntries
                    .filter((e) => e.reimbursed === 'NO')
                    .reduce((a, c) => a + Number(c.amount_taken_out || 0), 0)
                    .toLocaleString()}{' '}
                  DHS
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {expenseEntries
                  .filter((e) => e.reimbursed === 'NO')
                  .map((item) => (
                    <div
                      key={item.id}
                      className="studio-card"
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '0.6rem 0.85rem',
                        gap: '0.5rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.82rem', color: 'var(--text-primary)' }}>
                          {item.project_name}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          Payee: {item.who} &bull; {item.transaction_date}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <span className="font-mono tabular-nums" style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--sig-rose-text)' }}>
                          {Number(item.amount_taken_out).toLocaleString()} DHS
                        </span>
                        {canManage && (
                          <button
                            type="button"
                            className="studio-btn-primary"
                            style={{ fontSize: '0.72rem', padding: '0.32rem 0.7rem' }}
                            onClick={() => handleToggleReimbursed(item)}
                          >
                            Mark Reimbursed
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* RECORD ENTRY MODAL (EXPENSE OR INCOME) */}
      {isModalOpen && (
        <div className="studio-modal-backdrop" onClick={() => setIsModalOpen(false)}>
          <div className="studio-modal" style={{ maxWidth: '520px', position: 'relative' }} onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="studio-btn-ghost"
              style={{ position: 'absolute', top: '1rem', right: '1rem', padding: '0.35rem', borderRadius: '9999px' }}
              aria-label="Close modal"
            >
              <X size={18} />
            </button>

            <h2 className="font-display" style={{ fontSize: '1.45rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 0.25rem' }}>
              Record {entryType === 'income' ? 'Chapter Income' : 'Project Expense'} ({selectedYear})
            </h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 1.25rem' }}>
              {entryType === 'income'
                ? 'Record funds generated from bake sales, member dues, or CAS institutional grants.'
                : 'Log an expenditure. Reimbursement status (YES/NO) can be toggled directly in the table.'}
            </p>

            <form onSubmit={handleSaveEntry} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '0.75rem' }}>
                <div>
                  <label className="studio-label" style={{ display: 'block', marginBottom: '0.3rem' }}>Date *</label>
                  <input type="text" required className="studio-input" placeholder="Apr 2026" value={transDate} onChange={(e) => setTransDate(e.target.value)} />
                </div>

                <div>
                  <label className="studio-label" style={{ display: 'block', marginBottom: '0.3rem' }}>
                    {entryType === 'income' ? 'Income Source / Project *' : 'Project Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    className="studio-input"
                    placeholder={entryType === 'income' ? 'e.g. Bake Sale Proceeds' : 'e.g. CPR Training'}
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="studio-label" style={{ display: 'block', marginBottom: '0.3rem' }}>
                  {entryType === 'income' ? 'Organizer / Donor *' : 'Who? (Recipient / Organizer) *'}
                </label>
                <input
                  type="text"
                  required
                  className="studio-input"
                  placeholder={entryType === 'income' ? 'e.g. NHS Leadership, Sponsor' : 'e.g. CAS Nurse, Student Names'}
                  value={who}
                  onChange={(e) => setWho(e.target.value)}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label className="studio-label" style={{ display: 'block', marginBottom: '0.3rem' }}>Reason / Details *</label>
                  <input
                    type="text"
                    required
                    className="studio-input"
                    placeholder={entryType === 'income' ? 'e.g. Spring Bake Sale revenue' : 'e.g. Pizza, Case Packets, Costs Covered'}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </div>

                <div>
                  <label className="studio-label" style={{ display: 'block', marginBottom: '0.3rem' }}>Amount (DHS) *</label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="any"
                    className="studio-input font-mono tabular-nums"
                    placeholder="1000"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '0.5rem' }}>
                <button type="button" className="studio-btn-secondary" onClick={() => setIsModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="studio-btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : entryType === 'income' ? 'Record Income' : 'Record Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT BASELINE MODAL */}
      {isBaselineOpen && (
        <div className="studio-modal-backdrop" onClick={() => setIsBaselineOpen(false)}>
          <div className="studio-modal" style={{ maxWidth: '460px', position: 'relative' }} onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setIsBaselineOpen(false)}
              className="studio-btn-ghost"
              style={{ position: 'absolute', top: '1rem', right: '1rem', padding: '0.35rem', borderRadius: '9999px' }}
              aria-label="Close modal"
            >
              <X size={18} />
            </button>

            <h2 className="font-display" style={{ fontSize: '1.45rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 0.25rem' }}>
              Edit Baseline ({selectedYear})
            </h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 1.25rem' }}>
              Configure base chapter funding allocation and reporting date for this academic year.
            </p>

            <form onSubmit={handleSaveBaseline} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label className="studio-label" style={{ display: 'block', marginBottom: '0.3rem' }}>
                  Total Allocated Funds (DHS) *
                </label>
                <input
                  type="number"
                  required
                  className="studio-input font-mono tabular-nums"
                  value={baseTotalFunds}
                  onChange={(e) => setBaseTotalFunds(e.target.value)}
                />
              </div>

              <div>
                <label className="studio-label" style={{ display: 'block', marginBottom: '0.3rem' }}>
                  Balance As Of (Header Text) *
                </label>
                <input
                  type="text"
                  required
                  className="studio-input"
                  value={baseAsOfDate}
                  onChange={(e) => setBaseAsOfDate(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '0.5rem' }}>
                <button type="button" className="studio-btn-secondary" onClick={() => setIsBaselineOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="studio-btn-primary" disabled={saving}>
                  {saving ? 'Updating...' : 'Save Baseline'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
