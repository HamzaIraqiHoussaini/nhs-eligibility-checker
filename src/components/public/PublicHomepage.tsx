import React, { useState, useEffect, useRef } from 'react';
import { ThemeToggle } from '../common/ThemeToggle';
import { useChapterRules } from '../../hooks/useChapterRules';
import { parseFile, extractGradeLevel } from '../../parser';
import { MetricRing, SegmentedControl, StatusPill } from '../ui/StudioPrimitives';
import {
  ArrowRight,
  UploadCloud,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  Award,
  Users,
  BookOpen,
  ClipboardCheck,
  HeartHandshake,
  ChevronDown,
  FileText,
  RotateCcw,
  AlertTriangle,
  Menu,
  X,
} from 'lucide-react';

interface PublicHomepageProps {
  onNavigate: (tab: string) => void;
  onOpenAuth?: () => void;
  onDropScreenerFile?: (file: File) => void;
  user?: any;
}

interface InlineEvaluation {
  fileName: string;
  studentName: string;
  gradeLevel: number;
  average: number;
  threshold: number;
  hlCount: number;
  hasAEorBE: boolean;
  has3OrLower: boolean;
  isEligible: boolean;
  gradesCount: number;
  failReasons: string[];
}

export const PublicHomepage: React.FC<PublicHomepageProps> = ({
  onNavigate,
  onOpenAuth,
  onDropScreenerFile,
  user,
}) => {
  const { rules } = useChapterRules();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<string>('about');

  // Direct Report Card Upload State (Inline Screener)
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<InlineEvaluation | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Interactive Four Pillars Showcase
  const [activePillarIdx, setActivePillarIdx] = useState<number>(0);

  // Cohort Standards Explorer Tab
  const [cohortTab, setCohortTab] = useState<'g10' | 'ib' | 'senior'>('ib');
  // Active Approval Stage Focus
  const [activeStage, setActiveStage] = useState<number>(0);
  // Collapsible Rules Accordion
  const [openRuleIdx, setOpenRuleIdx] = useState<number>(0);

  // Scroll Progress Fallback & Section Tracking
  useEffect(() => {
    const sectionIds = ['about', 'pillars', 'standards', 'rules'];
    const handleScroll = () => {
      const scrollTop = window.scrollY;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const progress = docHeight > 0 ? Math.min(1, Math.max(0, scrollTop / docHeight)) : 0;
      document.documentElement.style.setProperty('--scroll-progress', progress.toFixed(4));

      const scrollPos = scrollTop + 180;
      for (let i = sectionIds.length - 1; i >= 0; i--) {
        const el = document.getElementById(sectionIds[i]);
        if (el && el.offsetTop <= scrollPos) {
          setActiveSection(sectionIds[i]);
          break;
        }
      }
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Purposeful Reveal Observer (progressive enhancement — visible if IO unsupported)
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>('.cas-reveal'));
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      els.forEach((el) => el.setAttribute('data-reveal', 'visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.setAttribute('data-reveal', 'visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -30px 0px' }
    );

    els.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.92) {
        el.setAttribute('data-reveal', 'visible');
      } else {
        el.setAttribute('data-reveal', 'pending');
        observer.observe(el);
      }
    });

    return () => observer.disconnect();
  }, []);

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    setActiveSection(id);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const handleReportCardUpload = async (file: File | undefined) => {
    if (!file) return;

    if (file.size > 25 * 1024 * 1024) {
      setScanError('File exceeds the 25MB limit. Please upload a standard CAS report card PDF or image.');
      setScanResult(null);
      return;
    }

    setIsParsing(true);
    setScanError(null);
    setScanResult(null);

    try {
      const parsed = await parseFile(file);

      if (parsed.error) {
        setScanError(parsed.error);
        return;
      }

      if (parsed.grades.length === 0) {
        setScanError(
          'No IB course grades were detected in this file. Please upload a Casablanca American School semester report card PDF or image, or use the manual grade calculator.'
        );
        return;
      }

      const gradeLevel = extractGradeLevel(parsed.fullText) || 10;
      const hlMatches = parsed.fullText.match(/\bHL\b|Higher\s+Level/gi);
      const hlCount = hlMatches ? Math.floor(hlMatches.length / 2) : 0;
      const threshold = gradeLevel >= 11 && hlCount >= 4 ? 5.6 : 5.8;

      const failReasons: string[] = [];
      if (parsed.average < threshold) {
        failReasons.push(`Average GPA ${parsed.average.toFixed(2)} is below the ${threshold.toFixed(2)} requirement.`);
      }
      if (parsed.has3OrLower) {
        failReasons.push('Contains one or more course grades of 3 or lower.');
      }
      if (parsed.hasAEorBE) {
        failReasons.push('Contains an Approaching (AE) or Beginning Expectations (BE) mark.');
      }

      const isEligible = parsed.average >= threshold && !parsed.has3OrLower && !parsed.hasAEorBE;

      setScanResult({
        fileName: file.name,
        studentName: parsed.studentName || 'CAS Report Card',
        gradeLevel,
        average: parsed.average,
        threshold,
        hlCount,
        hasAEorBE: parsed.hasAEorBE,
        has3OrLower: parsed.has3OrLower,
        isEligible,
        gradesCount: parsed.grades.length,
        failReasons,
      });
    } catch (err) {
      console.error('Homepage report card scan error:', err);
      setScanError('Could not read this file. Please try another PDF or open the Academic Eligibility Screener.');
    } finally {
      setIsParsing(false);
    }
  };

  const resetUpload = () => {
    setScanResult(null);
    setScanError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const navLinks = [
    { id: 'about', label: 'About NHS' },
    { id: 'pillars', label: 'The Four Pillars' },
    { id: 'standards', label: 'Requirements' },
    { id: 'rules', label: 'Chapter Rules' },
  ];

  const pillars = [
    {
      title: 'Scholarship',
      icon: <BookOpen size={18} />,
      image: '/images/cas-scholarship-ib.webp',
      imageAlt: 'Casablanca American School IB Diploma students conducting a chemistry experiment in CAS lab coats',
      imageAspect: '16 / 9',
      imagePosition: 'center 22%',
      benchmark: '5.80 / 7.00 IB GPA · 5.60 with 4 HL courses · No grade 3 or below',
      summary:
        'Commitment to learning and sustained academic rigor across every subject in Grades 10–12.',
      detail:
        'Scholarship at Casablanca American School is verified objectively from end-of-semester report cards. Candidates maintain a minimum unweighted mean of 5.80 out of 7.00 (or 5.60 when enrolled in four IB Higher Level courses) with zero grades at 3 or lower.',
    },
    {
      title: 'Leadership',
      icon: <Award size={18} />,
      image: '/images/cas-leadership-library.webp',
      imageAlt: 'Casablanca American School Upper School students collaborating on a project in the campus library',
      imageAspect: '16 / 9',
      imagePosition: 'center 25%',
      benchmark: `${rules.no_projects_led_required ? 'Waived this semester' : `Lead ${rules.required_projects_led}+ approved project per semester`}`,
      summary:
        'Taking initiative in school and community life, guiding peers responsibly, and delivering real outcomes.',
      detail:
        'CAS NHS members lead by execution, not titles alone. Each semester, active members plan, budget, and direct student-run campus or community initiatives through proposal sign-off, team coordination, and final reflection.',
    },
    {
      title: 'Service',
      icon: <Users size={18} />,
      image: '/images/cas-nhs-service.webp',
      imageAlt: 'CAS National Honor Society members tutoring students at school and conducting Casablanca community outreach',
      imageAspect: '21 / 9',
      imagePosition: 'center 30%',
      benchmark: `${rules.no_volunteering_required ? 'Waived this semester' : `Volunteer in ${rules.required_volunteering}+ chapter initiatives per semester`}`,
      summary:
        'Voluntarily contributing time and effort to benefit CAS and the wider Casablanca community.',
      detail:
        'Members give their time freely without expecting academic credit or personal reward—supporting peer-led projects across campus, tutoring fellow students, and strengthening partnerships with Casablanca charitable organizations.',
    },
    {
      title: 'Character',
      icon: <ShieldCheck size={18} />,
      image: '/images/cas-library-study.webp',
      imageAlt: 'Casablanca American School Upper School students studying together inside the campus library',
      imageAspect: '16 / 9',
      imagePosition: 'center 35%',
      benchmark: 'Zero AE or BE marks · Clean disciplinary and attendance standing',
      summary:
        'Practicing academic honesty, reliability, and mutual respect in every classroom and chapter meeting.',
      detail:
        'Character upholds the integrity of the entire chapter. Members maintain exemplary conduct records with zero Approaching Expectations (AE) or Beginning Expectations (BE) evaluations and uphold regular chapter meeting attendance.',
    },
  ];

  const activePillar = pillars[activePillarIdx];

  const ruleArticles = [
    {
      code: '01',
      title: 'Academic Eligibility & Course Floor',
      body: rules.academic_rules_summary,
    },
    {
      code: '02',
      title: 'Semester Service & Leadership Quotas',
      body: rules.participation_rules_summary,
    },
    {
      code: '03',
      title: 'Attendance & Chapter Probation',
      body: rules.probation_rules_summary,
    },
    {
      code: '04',
      title: 'Dismissal & Integrity Protocol',
      body: rules.dismissal_rules_summary,
    },
  ];

  return (
    <div style={{ minHeight: '100vh', width: '100%' }}>
      {/* Top Reading Scroll Progress Rail (CSS Scroll-Driven with JS Fallback) */}
      <div className="cas-scroll-progress" aria-hidden="true" />

      {/* Floating Frosted Top Navigation */}
      <div className="studio-horizon-wrap">
        <header className="studio-horizon">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.6rem',
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              padding: '0.2rem',
              color: 'var(--text-primary)',
              minWidth: 0,
            }}
          >
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: '10px',
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '4px',
                flexShrink: 0,
              }}
            >
              <img
                src="/cas-logo.png"
                alt="Casablanca American School"
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            </div>
            <div style={{ textAlign: 'left', lineHeight: 1.2, minWidth: 0 }}>
              <div className="font-display sm:hidden" style={{ fontWeight: 700, fontSize: '0.94rem', whiteSpace: 'nowrap' }}>
                CAS NHS
              </div>
              <div className="font-display hidden sm:block" style={{ fontWeight: 700, fontSize: '0.94rem', whiteSpace: 'nowrap' }}>
                National Honor Society
              </div>
              <div className="font-mono hidden sm:block" style={{ fontSize: '0.75rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                Casablanca American School
              </div>
            </div>
          </button>

          <nav className="studio-horizon-nav-desktop studio-segmented" aria-label="Homepage Sections">
            {navLinks.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className={`studio-segmented-btn ${activeSection === item.id ? 'active' : ''}`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
            <ThemeToggle />
            <button
              type="button"
              onClick={() => onNavigate('screener')}
              className="studio-btn-secondary hidden md:inline-flex"
              style={{ padding: '0.45rem 0.85rem', fontSize: '0.82rem', whiteSpace: 'nowrap' }}
            >
              Eligibility Calculator
            </button>
            {user ? (
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="studio-btn-primary"
                style={{ padding: '0.46rem 0.92rem', fontSize: '0.82rem', whiteSpace: 'nowrap' }}
              >
                Member Portal <ArrowRight size={14} />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth && onOpenAuth()}
                className="studio-btn-primary"
                style={{ padding: '0.46rem 0.92rem', fontSize: '0.82rem', whiteSpace: 'nowrap' }}
              >
                Sign In <ArrowRight size={14} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((p) => !p)}
              className="studio-btn-ghost md:hidden"
              style={{ padding: '0.4rem', flexShrink: 0 }}
              aria-label="Open navigation menu"
            >
              {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </header>
      </div>

      {mobileMenuOpen && (
        <div
          className="studio-modal-backdrop"
          style={{ alignItems: 'flex-start', paddingTop: '4.75rem' }}
          onClick={() => setMobileMenuOpen(false)}
        >
          <div className="studio-modal" style={{ maxWidth: '420px', padding: '1rem' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              {navLinks.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="studio-btn-ghost"
                  style={{ justifyContent: 'flex-start', fontSize: '0.9rem' }}
                  onClick={() => scrollToSection(s.id)}
                >
                  {s.label}
                </button>
              ))}
              <button type="button" className="studio-btn-primary" style={{ marginTop: '0.5rem' }} onClick={() => onNavigate('screener')}>
                Open Manual Grade Calculator
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="studio-workspace" style={{ paddingTop: '2.5rem' }}>
        {/* 1. ASYMMETRIC HERO + DIRECT REPORT CARD UPLOAD SCREENER */}
        <section
          id="overview"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: '2.25rem',
            alignItems: 'center',
            marginBottom: '3.5rem',
          }}
        >
          {/* Left Hero Copy */}
          <div className="studio-enter">
            <h1
              className="font-display"
              style={{
                fontSize: 'clamp(2.35rem, 4.6vw, 3.6rem)',
                fontWeight: 700,
                lineHeight: 1.04,
                margin: '0 0 1.25rem',
                letterSpacing: '-0.03em',
                color: 'var(--text-primary)',
                maxWidth: '14ch',
              }}
            >
              National Honor Society at{' '}
              <span style={{ color: 'var(--accent-text)' }}>CAS</span>
            </h1>

            <p
              style={{
                fontSize: '1.03rem',
                color: 'var(--text-secondary)',
                lineHeight: 1.65,
                maxWidth: '52ch',
                margin: '0 0 1.75rem',
              }}
            >
              The Casablanca American School chapter recognizes Upper School students in Grades 10–12 who demonstrate distinction in Scholarship, Leadership, Service, and Character across campus and the wider Casablanca{'\u00A0'}community.
            </p>

            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '2rem' }}>
              <button
                type="button"
                onClick={() => (user ? onNavigate('dashboard') : onOpenAuth && onOpenAuth())}
                className="studio-btn-primary"
                style={{ padding: '0.76rem 1.35rem', fontSize: '0.9rem' }}
              >
                {user ? 'Open Member Portal' : 'Member Portal Sign In'} <ArrowRight size={16} />
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('about')}
                className="studio-btn-secondary"
                style={{ padding: '0.76rem 1.35rem', fontSize: '0.9rem' }}
              >
                Learn About CAS NHS
              </button>
            </div>

            {/* Flat Hairline Chapter Benchmarks (No Nested Cards) */}
            <div
              style={{
                borderTop: '1px solid var(--border-subtle)',
                paddingTop: '1.15rem',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                gap: '1rem',
              }}
            >
              <div>
                <div className="studio-label">Standard IB GPA</div>
                <div className="font-mono tabular-nums" style={{ fontSize: '1.05rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '0.2rem' }}>
                  5.80 <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>/ 7.00</span>
                </div>
              </div>
              <div>
                <div className="studio-label">4 IB HL Track</div>
                <div className="font-mono tabular-nums" style={{ fontSize: '1.05rem', fontWeight: 600, color: 'var(--accent-text)', marginTop: '0.2rem' }}>
                  5.60 <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>/ 7.00</span>
                </div>
              </div>
              <div>
                <div className="studio-label">Semester Quota</div>
                <div className="font-mono tabular-nums" style={{ fontSize: '1.05rem', fontWeight: 600, color: 'var(--sig-emerald-text)', marginTop: '0.2rem' }}>
                  {rules.no_projects_led_required ? '0' : rules.required_projects_led} Led ·{' '}
                  {rules.no_volunteering_required ? '0' : rules.required_volunteering} Vol
                </div>
              </div>
            </div>
          </div>

          {/* Right Panel: Direct Report Card Upload & Instant Eligibility Check */}
          <div
            className="studio-card studio-enter"
            style={{
              padding: '1.6rem',
              borderColor: 'var(--border-strong)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.75rem',
                paddingBottom: '1rem',
                borderBottom: '1px solid var(--border-subtle)',
                flexWrap: 'wrap',
              }}
            >
              <div>
                <h2 className="font-display" style={{ margin: 0, fontSize: '1.28rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Instant Eligibility Check
                </h2>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                  Processed locally in your browser · Never uploaded to a server
                </div>
              </div>
              {scanResult && (
                <StatusPill tone={scanResult.isEligible ? 'emerald' : 'rose'} dot>
                  {scanResult.isEligible ? 'Eligible' : 'Ineligible'}
                </StatusPill>
              )}
            </div>

            {/* State 1: Scanning Progress */}
            {isParsing && (
              <div
                style={{
                  position: 'relative',
                  overflow: 'hidden',
                  margin: '1.1rem -1.6rem 0',
                  padding: '2.75rem 1.6rem',
                  borderTop: '1px dashed var(--accent-border)',
                  borderBottom: '1px dashed var(--accent-border)',
                  backgroundColor: 'var(--accent-soft)',
                  textAlign: 'center',
                }}
              >
                <div className="cas-scan-beam" aria-hidden="true" />
                <div className="spinner" style={{ margin: '0 auto 1rem' }} />
                <div className="font-display" style={{ fontSize: '1.05rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Analyzing Report Card
                </div>
                <p style={{ margin: '0.35rem auto 0', fontSize: '0.86rem', color: 'var(--text-secondary)', maxWidth: '38ch' }}>
                  Extracting IB subject scores, checking course floors, and verifying conduct marks.
                </p>
              </div>
            )}

            {/* State 2: Instant Evaluation Result */}
            {!isParsing && scanResult && (
              <div style={{ marginTop: '1.15rem' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '1.25rem',
                    paddingBottom: '1.1rem',
                    borderBottom: '1px solid var(--border-subtle)',
                    flexWrap: 'wrap',
                  }}
                >
                  <MetricRing
                    percent={Math.min(100, Math.max(0, (scanResult.average / 7) * 100))}
                    size={112}
                    strokeWidth={8}
                    color={scanResult.isEligible ? 'var(--sig-emerald)' : 'var(--sig-rose)'}
                    centerLabel={scanResult.average.toFixed(2)}
                    centerSublabel={`Need >= ${scanResult.threshold.toFixed(2)}`}
                  />

                  <div style={{ flex: 1, minWidth: 185 }}>
                    <div className="font-display" style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {scanResult.studentName}
                    </div>
                    <div className="font-mono" style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                      Grade {scanResult.gradeLevel} · {scanResult.gradesCount} courses evaluated
                      {scanResult.hlCount >= 4 ? ' · 4 HL track' : ''}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.3rem', wordBreak: 'break-all' }}>
                      {scanResult.fileName}
                    </div>
                  </div>
                </div>

                {/* Hairline Metric Verification Rows */}
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '0.72rem 0',
                      borderBottom: '1px solid var(--border-subtle)',
                      fontSize: '0.86rem',
                    }}
                  >
                    <span style={{ color: 'var(--text-secondary)' }}>Minimum GPA Cutoff</span>
                    <span
                      className="font-mono tabular-nums"
                      style={{
                        fontWeight: 600,
                        color: scanResult.average >= scanResult.threshold ? 'var(--sig-emerald-text)' : 'var(--sig-rose-text)',
                      }}
                    >
                      {scanResult.average.toFixed(2)} / {scanResult.threshold.toFixed(2)}
                    </span>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '0.72rem 0',
                      borderBottom: '1px solid var(--border-subtle)',
                      fontSize: '0.86rem',
                    }}
                  >
                    <span style={{ color: 'var(--text-secondary)' }}>Course Grade Floor</span>
                    <span
                      style={{
                        fontWeight: 600,
                        color: scanResult.has3OrLower ? 'var(--sig-rose-text)' : 'var(--sig-emerald-text)',
                      }}
                    >
                      {scanResult.has3OrLower ? 'Grade <= 3 Found' : 'All Grades >= 4'}
                    </span>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '0.72rem 0',
                      borderBottom: '1px solid var(--border-subtle)',
                      fontSize: '0.86rem',
                    }}
                  >
                    <span style={{ color: 'var(--text-secondary)' }}>Conduct &amp; Effort Record</span>
                    <span
                      style={{
                        fontWeight: 600,
                        color: scanResult.hasAEorBE ? 'var(--sig-rose-text)' : 'var(--sig-emerald-text)',
                      }}
                    >
                      {scanResult.hasAEorBE ? 'AE / BE Flag Detected' : 'Clean Standing (No AE/BE)'}
                    </span>
                  </div>
                </div>

                {scanResult.failReasons.length > 0 && (
                  <div style={{ marginTop: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    {scanResult.failReasons.map((reason) => (
                      <div key={reason} style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', color: 'var(--sig-rose-text)' }}>
                        <XCircle size={14} style={{ flexShrink: 0 }} />
                        <span>{reason}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', gap: '0.6rem', marginTop: '1.1rem', flexWrap: 'wrap' }}>
                  <button type="button" className="studio-btn-secondary" style={{ flex: 1, fontSize: '0.84rem' }} onClick={resetUpload}>
                    <RotateCcw size={14} /> Check Another File
                  </button>
                  <button
                    type="button"
                    className="studio-btn-primary"
                    style={{ flex: 1, fontSize: '0.84rem' }}
                    onClick={() => onNavigate('screener')}
                  >
                    Manual Calculator <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            )}

            {/* State 3: Error Recovery */}
            {!isParsing && !scanResult && scanError && (
              <div style={{ marginTop: '1.15rem' }}>
                <div
                  style={{
                    margin: '0 -1.6rem',
                    padding: '1.1rem 1.6rem',
                    borderTop: '1px solid var(--sig-rose-border)',
                    borderBottom: '1px solid var(--sig-rose-border)',
                    backgroundColor: 'var(--sig-rose-bg)',
                    color: 'var(--sig-rose-text)',
                    fontSize: '0.86rem',
                    lineHeight: 1.55,
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.6rem',
                  }}
                >
                  <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{scanError}</span>
                </div>
                <div style={{ display: 'flex', gap: '0.6rem', marginTop: '1rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="studio-btn-primary"
                    style={{ flex: 1, fontSize: '0.84rem' }}
                    onClick={() => {
                      resetUpload();
                      fileInputRef.current?.click();
                    }}
                  >
                    <UploadCloud size={15} /> Try Another File
                  </button>
                  <button
                    type="button"
                    className="studio-btn-secondary"
                    style={{ flex: 1, fontSize: '0.84rem' }}
                    onClick={() => onNavigate('screener')}
                  >
                    Open Manual Calculator
                  </button>
                </div>
              </div>
            )}

            {/* State 4: Default Direct Upload Stage */}
            {!isParsing && !scanResult && !scanError && (
              <div>
                <div
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file && onDropScreenerFile && user && (user.role === 'leadership' || user.role === 'supervisor')) {
                      onDropScreenerFile(file);
                    } else {
                      handleReportCardUpload(file);
                    }
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    margin: '1.1rem -1.6rem 0',
                    padding: '2.2rem 1.6rem',
                    borderTop: '1.5px dashed',
                    borderBottom: '1.5px dashed',
                    borderColor: isDragging ? 'var(--accent)' : 'var(--border-strong)',
                    backgroundColor: isDragging ? 'var(--accent-soft)' : 'var(--bg-well)',
                    cursor: 'pointer',
                    textAlign: 'center',
                    transition: 'border-color 0.16s ease, background-color 0.16s ease',
                  }}
                >
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.55rem',
                      marginBottom: '0.45rem',
                    }}
                  >
                    <UploadCloud size={21} style={{ color: 'var(--accent-text)', flexShrink: 0 }} />
                    <span className="font-display" style={{ fontSize: '1.08rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                      Upload Your CAS Report Card
                    </span>
                  </div>
                  <p style={{ margin: '0 auto 1.15rem', fontSize: '0.88rem', color: 'var(--text-secondary)', maxWidth: '34ch', lineHeight: 1.55 }}>
                    Drop a CAS semester report card PDF or image here to check GPA, course floors, and conduct eligibility immediately.
                  </p>
                  <span className="studio-btn-primary" style={{ fontSize: '0.84rem', padding: '0.56rem 1.15rem' }}>
                    <FileText size={15} /> Select PDF or Image
                  </span>
                </div>

                <div
                  style={{
                    marginTop: '1rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                    fontSize: '0.82rem',
                    color: 'var(--text-muted)',
                  }}
                >
                  <span>No report card handy?</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('screener')}
                    className="studio-btn-ghost"
                    style={{ padding: '0.25rem 0.5rem', color: 'var(--accent-text)', fontSize: '0.82rem' }}
                  >
                    Enter grades manually <ArrowRight size={13} />
                  </button>
                </div>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,image/*"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file && onDropScreenerFile && user && (user.role === 'leadership' || user.role === 'supervisor')) {
                  onDropScreenerFile(file);
                } else {
                  handleReportCardUpload(file);
                }
              }}
            />
          </div>
        </section>

        {/* 2. CAMPUS ARCHITECTURAL PHOTOGRAPH & ABOUT NHS AT CAS */}
        <section id="about" className="cas-reveal" style={{ marginBottom: '4rem' }}>
          <figure style={{ margin: '0 0 2.25rem' }}>
            <div className="cas-photo-frame" style={{ aspectRatio: '21 / 9', minHeight: 240, maxHeight: 460 }}>
              <img
                src="/images/cas-campus-lobby.webp"
                alt="Casablanca American School main reception hall displaying the school crest and Established in 1973 lettering"
                style={{ objectPosition: 'center center' }}
              />
            </div>
            <figcaption
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem',
                paddingTop: '0.85rem',
                borderBottom: '1px solid var(--border-subtle)',
                paddingBottom: '0.85rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <img
                  src="/cas-logo.png"
                  alt="CAS Crest"
                  style={{ width: 22, height: 22, objectFit: 'contain' }}
                />
                <img
                  src="/nhs-logo-color.png"
                  alt="National Honor Society Emblem"
                  style={{ width: 22, height: 22, objectFit: 'contain' }}
                />
                <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Casablanca American School · Upper School Chapter
                </span>
              </div>
              <span className="font-mono" style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Grades 10–12 · IB World School
              </span>
            </figcaption>
          </figure>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: '2.25rem',
            }}
          >
            <div>
              <h2 className="font-display" style={{ margin: '0 0 0.85rem', fontSize: '1.6rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                What Is the National Honor Society?
              </h2>
              <p style={{ margin: '0 0 0.9rem', fontSize: '0.96rem', color: 'var(--text-secondary)', lineHeight: 1.7, maxWidth: '58ch' }}>
                Founded in 1921 by the National Association of Secondary School Principals (NASSP), the National Honor Society is an internationally respected organization recognizing high school students who demonstrate distinction beyond grades alone.
              </p>
              <p style={{ margin: 0, fontSize: '0.96rem', color: 'var(--text-secondary)', lineHeight: 1.7, maxWidth: '58ch' }}>
                Membership selects students who unite excellence across four pillars—Scholarship, Leadership, Service, and Character—and asks them to translate academic promise into consistent civic responsibility.
              </p>
            </div>

            <div>
              <h2 className="font-display" style={{ margin: '0 0 0.85rem', fontSize: '1.6rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                NHS at Casablanca American School
              </h2>
              <p style={{ margin: '0 0 0.9rem', fontSize: '0.96rem', color: 'var(--text-secondary)', lineHeight: 1.7, maxWidth: '58ch' }}>
                The CAS Chapter anchors these standards within our IB World School curriculum for students in Grades 10 through 12. Selection begins with objective end-of-semester transcript and conduct screening anchored in chapter bylaws.
              </p>
              <p style={{ margin: 0, fontSize: '0.96rem', color: 'var(--text-secondary)', lineHeight: 1.7, maxWidth: '58ch' }}>
                Guided by elected student officers, the NHS Faculty Supervisor, and Upper School Administration, members convene weekly to organize service initiatives, steward chapter funds, and uphold rigorous accountability.
              </p>
            </div>
          </div>
        </section>

        {/* 3. INTERACTIVE FOUR PILLARS SHOWCASE */}
        <section
          id="pillars"
          className="cas-reveal"
          style={{
            paddingTop: '2.5rem',
            borderTop: '1px solid var(--border-subtle)',
            marginBottom: '4rem',
          }}
        >
          <div style={{ marginBottom: '1.75rem' }}>
            <h2 className="font-display" style={{ margin: '0 0 0.45rem', fontSize: '1.8rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              The Four Pillars of NHS
            </h2>
            <p style={{ margin: 0, fontSize: '0.96rem', color: 'var(--text-secondary)', maxWidth: '60ch', lineHeight: 1.65 }}>
              Every CAS candidate is evaluated—and every active member is expected to grow—across these four foundational commitments. Select a pillar to inspect its chapter standard.
            </p>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: '2rem',
              alignItems: 'stretch',
            }}
          >
            {/* Left Interactive Hairline Selector */}
            <div style={{ display: 'flex', flexDirection: 'column', borderTop: '1px solid var(--border-subtle)' }}>
              {pillars.map((pillar, idx) => {
                const isSelected = activePillarIdx === idx;
                return (
                  <button
                    key={pillar.title}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setActivePillarIdx(idx)}
                    style={{
                      textAlign: 'left',
                      padding: '1.15rem 1rem',
                      backgroundColor: isSelected ? 'var(--bg-surface)' : 'transparent',
                      border: 'none',
                      borderBottom: '1px solid var(--border-subtle)',
                      borderLeft: isSelected ? '3px solid var(--accent)' : '3px solid transparent',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '0.9rem',
                      transition: 'background-color 0.16s ease, border-color 0.16s ease',
                    }}
                  >
                    <span
                      style={{
                        color: isSelected ? 'var(--accent-text)' : 'var(--text-muted)',
                        marginTop: 2,
                        flexShrink: 0,
                        display: 'inline-flex',
                      }}
                    >
                      {pillar.icon}
                    </span>
                    <div>
                      <div className="font-display" style={{ fontSize: '1.12rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                        {pillar.title}
                      </div>
                      <div style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginTop: '0.25rem', lineHeight: 1.5, maxWidth: '46ch' }}>
                        {pillar.summary}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right Active Pillar Showcase Panel */}
            <div className="studio-card" style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '1.1rem' }}>
              <div className="cas-photo-frame" style={{ aspectRatio: activePillar.imageAspect, maxHeight: 260 }}>
                <img
                  src={activePillar.image}
                  alt={activePillar.imageAlt}
                  style={{ objectPosition: activePillar.imagePosition }}
                />
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.5rem' }}>
                  <span style={{ color: 'var(--accent-text)', display: 'inline-flex' }}>{activePillar.icon}</span>
                  <h3 className="font-display" style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {activePillar.title}
                  </h3>
                </div>
                <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.65, maxWidth: '58ch' }}>
                  {activePillar.detail}
                </p>
              </div>

              <div
                style={{
                  paddingTop: '0.85rem',
                  borderTop: '1px solid var(--border-subtle)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.75rem',
                  flexWrap: 'wrap',
                }}
              >
                <span className="studio-label">Chapter Benchmark</span>
                <span className="font-mono" style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--accent-text)' }}>
                  {activePillar.benchmark}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 4. WHAT CAS NHS DOES (DOCUMENTARY PHOTOGRAPHY + EDITORIAL LIST) */}
        <section
          id="impact"
          className="cas-reveal"
          style={{
            paddingTop: '2.5rem',
            borderTop: '1px solid var(--border-subtle)',
            marginBottom: '4rem',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
            gap: '2.25rem',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="cas-photo-frame" style={{ aspectRatio: '12 / 5' }}>
              <img
                src="/images/cas-nhs-service.webp"
                alt="CAS National Honor Society students tutoring peers on campus and volunteering in Casablanca"
                style={{ objectPosition: 'center 25%' }}
              />
            </div>
            <div className="cas-photo-frame" style={{ aspectRatio: '21 / 9' }}>
              <img
                src="/images/cas-campus-courtyard.webp"
                alt="Casablanca American School courtyard zellige fountain, arched walkway, and graduating honor plaques"
                style={{ objectPosition: 'center center' }}
              />
            </div>
          </div>

          <div>
            <h2 className="font-display" style={{ margin: '0 0 0.55rem', fontSize: '1.8rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              What CAS NHS Does
            </h2>
            <p style={{ margin: '0 0 1.4rem', fontSize: '0.95rem', color: 'var(--text-secondary)', lineHeight: 1.65, maxWidth: '56ch' }}>
              Every semester, members turn chapter membership into organized student initiatives across Casablanca American School and local partner communities.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', borderTop: '1px solid var(--border-subtle)' }}>
              {[
                {
                  icon: <HeartHandshake size={16} />,
                  title: 'Student-Led Service Projects',
                  desc: 'Members propose, budget, and direct charity drives, tutoring programs, sustainability efforts, and campus awareness campaigns.',
                },
                {
                  icon: <Users size={16} />,
                  title: 'Peer Volunteering & Annual Events',
                  desc: 'Members support fellow student teams and collaborate on flagship annual CAS events assisting partner schools and local organizations.',
                },
                {
                  icon: <ClipboardCheck size={16} />,
                  title: 'Three-Stage Project Governance',
                  desc: 'Proposals clear Student Leadership, the NHS Faculty Supervisor, and Upper School Administration before funds or campus space are committed.',
                },
                {
                  icon: <CheckCircle2 size={16} />,
                  title: 'Ongoing Standing & Recognition',
                  desc: 'Weekly chapter meetings, verified participation logs, and transparent budgeting culminate in official NHS Honors recognition upon graduation.',
                },
              ].map((item) => (
                <div
                  key={item.title}
                  style={{
                    padding: '0.95rem 0',
                    borderBottom: '1px solid var(--border-subtle)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.85rem',
                  }}
                >
                  <span style={{ color: 'var(--accent-text)', marginTop: 2, flexShrink: 0, display: 'inline-flex' }}>
                    {item.icon}
                  </span>
                  <div>
                    <div className="font-display" style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {item.title}
                    </div>
                    <p style={{ margin: '0.22rem 0 0', fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.55, maxWidth: '54ch' }}>
                      {item.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. ACADEMIC REQUIREMENTS & 3-STAGE APPROVAL PIPELINE */}
        <section
          id="standards"
          className="cas-reveal"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: '1.5rem',
            marginBottom: '3.5rem',
          }}
        >
          {/* Academic Requirements Panel */}
          <div className="studio-card" style={{ padding: '1.6rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '1.25rem' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
                <h2 className="font-display" style={{ margin: 0, fontSize: '1.45rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Academic Requirements
                </h2>
                <SegmentedControl
                  value={cohortTab}
                  onChange={setCohortTab}
                  options={[
                    { value: 'g10', label: 'Grade 10' },
                    { value: 'ib', label: 'Gr 11–12 IB' },
                    { value: 'senior', label: 'Grade 12' },
                  ]}
                />
              </div>

              {cohortTab === 'g10' && (
                <div>
                  <div
                    style={{
                      padding: '1rem 0',
                      borderTop: '1px solid var(--border-subtle)',
                      borderBottom: '1px solid var(--border-subtle)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '0.75rem',
                      marginBottom: '1rem',
                    }}
                  >
                    <div>
                      <div className="studio-label">Required Unweighted Mean</div>
                      <div className="font-display tabular-nums" style={{ fontSize: '1.9rem', fontWeight: 700 }}>
                        5.80 <span style={{ fontSize: '0.92rem', color: 'var(--text-muted)' }}>/ 7.00</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <StatusPill tone="amber">PE Excluded</StatusPill>
                      <StatusPill tone="amber">Design Tech Excluded</StatusPill>
                    </div>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.65, maxWidth: '56ch' }}>
                    Calculated across core academic courses only—Physical Education and Design Technology grades are omitted from the mean. No subject grade of <strong>3 or lower</strong>, and no <strong>AE or BE</strong> conduct marks.
                  </p>
                </div>
              )}

              {cohortTab === 'ib' && (
                <div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      borderTop: '1px solid var(--border-subtle)',
                      borderBottom: '1px solid var(--border-subtle)',
                      marginBottom: '1rem',
                    }}
                  >
                    <div style={{ padding: '1rem 0.75rem 1rem 0', borderRight: '1px solid var(--border-subtle)' }}>
                      <div className="studio-label">Standard IB DP</div>
                      <div className="font-display tabular-nums" style={{ fontSize: '1.75rem', fontWeight: 700, marginTop: '0.2rem' }}>
                        5.80
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>3 Higher Level courses</div>
                    </div>
                    <div style={{ padding: '1rem 0 1rem 1rem' }}>
                      <div className="studio-label" style={{ color: 'var(--accent-text)' }}>4 HL Exception</div>
                      <div className="font-display tabular-nums" style={{ fontSize: '1.75rem', fontWeight: 700, color: 'var(--accent-text)', marginTop: '0.2rem' }}>
                        5.60
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Verified 4 IB HL schedule</div>
                    </div>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.65, maxWidth: '56ch' }}>
                    For Grades 11–12 IB Diploma students, every academic subject contributes to the unweighted mean. Any single subject at <strong>3 or below</strong> or an <strong>AE/BE</strong> evaluation triggers disqualification.
                  </p>
                </div>
              )}

              {cohortTab === 'senior' && (
                <div>
                  <div
                    style={{
                      padding: '1rem 0',
                      borderTop: '1px solid var(--border-subtle)',
                      borderBottom: '1px solid var(--border-subtle)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '0.75rem',
                      marginBottom: '1rem',
                    }}
                  >
                    <div>
                      <div className="studio-label">Senior Standing</div>
                      <div className="font-display" style={{ fontSize: '1.35rem', fontWeight: 700, marginTop: '0.15rem' }}>
                        Semester 1 Senior Completion
                      </div>
                    </div>
                    <StatusPill tone="emerald" dot>Honors Recognition</StatusPill>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.65, maxWidth: '56ch' }}>
                    Grade 12 members fulfill service, project leadership, and attendance obligations through the end of Semester 1, transitioning seamlessly into graduated CAS NHS honors standing upon term completion.
                  </p>
                </div>
              )}
            </div>

            <div style={{ paddingTop: '0.85rem', borderTop: '1px solid var(--border-subtle)' }}>
              <button
                type="button"
                className="studio-btn-secondary"
                style={{ width: '100%', fontSize: '0.86rem' }}
                onClick={() => onNavigate('screener')}
              >
                Open Interactive Academic Eligibility Screener <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* 3-Stage Governance Pipeline */}
          <div className="studio-card" style={{ padding: '1.6rem' }}>
            <h2 className="font-display" style={{ margin: '0 0 0.4rem', fontSize: '1.45rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              Three-Stage Project Review
            </h2>
            <p style={{ margin: '0 0 1.2rem', fontSize: '0.88rem', color: 'var(--text-secondary)', maxWidth: '52ch', lineHeight: 1.55 }}>
              Every proposed service project advances sequentially through three independent institutional checkpoints.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', borderTop: '1px solid var(--border-subtle)' }}>
              {[
                {
                  step: 'Stage 1',
                  title: 'Chapter Student Leadership',
                  desc: 'Reviews project scope, student team balance, logistical readiness, and alignment with CAS NHS service goals.',
                },
                {
                  step: 'Stage 2',
                  title: 'NHS Faculty Supervisor',
                  desc: 'Audits chapter bylaw compliance independently from the candidate’s day-to-day faculty Project Advisor.',
                },
                {
                  step: 'Stage 3',
                  title: 'Upper School Administration',
                  desc: 'Grants final school authorization prior to campus scheduling and chapter treasury reimbursements.',
                },
              ].map((s, idx) => {
                const selected = activeStage === idx;
                return (
                  <button
                    key={s.step}
                    type="button"
                    aria-pressed={selected}
                    onMouseEnter={() => setActiveStage(idx)}
                    onClick={() => setActiveStage(idx)}
                    style={{
                      textAlign: 'left',
                      padding: '1rem 0.75rem',
                      border: 'none',
                      borderBottom: '1px solid var(--border-subtle)',
                      borderLeft: selected ? '3px solid var(--accent)' : '3px solid transparent',
                      backgroundColor: selected ? 'var(--accent-soft)' : 'transparent',
                      cursor: 'pointer',
                      transition: 'background-color 0.16s ease, border-color 0.16s ease',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '0.9rem',
                    }}
                  >
                    <span
                      className="font-mono"
                      style={{
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        color: selected ? 'var(--accent-text)' : 'var(--text-muted)',
                        minWidth: '58px',
                        paddingTop: 2,
                      }}
                    >
                      {s.step}
                    </span>
                    <div>
                      <div className="font-display" style={{ fontSize: '0.98rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                        {s.title}
                      </div>
                      <p style={{ margin: '0.2rem 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5, maxWidth: '48ch' }}>
                        {s.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 6. CHAPTER RULES & BYLAWS */}
        <section
          id="rules"
          className="cas-reveal"
          style={{
            paddingTop: '2.5rem',
            borderTop: '1px solid var(--border-subtle)',
            marginBottom: '3rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '0.85rem', marginBottom: '1.35rem' }}>
            <div>
              <h2 className="font-display" style={{ margin: '0 0 0.35rem', fontSize: '1.65rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                Chapter Rules &amp; Bylaws
              </h2>
              <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--text-secondary)', maxWidth: '58ch' }}>
                Live constitutional standards governing membership at Casablanca American School.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <a
                href="/terms"
                className="studio-btn-secondary"
                style={{ fontSize: '0.82rem', padding: '0.46rem 0.9rem', textDecoration: 'none' }}
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    onNavigate('terms');
                  }
                }}
              >
                <FileText size={14} /> Terms of Use
              </a>
              <a
                href="/privacy"
                className="studio-btn-secondary"
                style={{ fontSize: '0.82rem', padding: '0.46rem 0.9rem', textDecoration: 'none' }}
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    onNavigate('privacy');
                  }
                }}
              >
                <ShieldCheck size={14} /> Privacy Policy
              </a>
              <button
                type="button"
                className="studio-btn-primary"
                style={{ fontSize: '0.82rem', padding: '0.46rem 0.95rem' }}
                onClick={() => (user ? onNavigate('rules') : onOpenAuth && onOpenAuth())}
              >
                <BookOpen size={14} /> {user ? 'View Full Chapter Rules' : 'Member Sign In'}
              </button>
            </div>
          </div>

          <div style={{ borderTop: '1px solid var(--border-subtle)' }}>
            {ruleArticles.map((art, idx) => {
              const isOpen = openRuleIdx === idx;
              return (
                <div
                  key={art.code}
                  style={{
                    borderBottom: '1px solid var(--border-subtle)',
                    backgroundColor: isOpen ? 'var(--bg-surface)' : 'transparent',
                    transition: 'background-color 0.16s ease',
                  }}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenRuleIdx(isOpen ? -1 : idx)}
                    style={{
                      width: '100%',
                      padding: '1.05rem 0.75rem',
                      background: 'transparent',
                      border: 'none',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem',
                      cursor: 'pointer',
                      color: 'var(--text-primary)',
                      textAlign: 'left',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
                      <span className="font-mono" style={{ fontSize: '0.8rem', color: 'var(--accent-text)', fontWeight: 600 }}>
                        {art.code}
                      </span>
                      <span className="font-display" style={{ fontSize: '1.02rem', fontWeight: 600 }}>
                        {art.title}
                      </span>
                    </div>
                    <ChevronDown
                      size={17}
                      style={{
                        color: 'var(--text-muted)',
                        transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: 'transform 0.18s ease',
                        flexShrink: 0,
                      }}
                    />
                  </button>
                  {isOpen && (
                    <div
                      style={{
                        padding: '0 0.75rem 1.15rem 2.9rem',
                        fontSize: '0.9rem',
                        color: 'var(--text-secondary)',
                        lineHeight: 1.65,
                        maxWidth: '68ch',
                      }}
                    >
                      {art.body}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Footer */}
        <footer
          style={{
            borderTop: '1px solid var(--border-subtle)',
            paddingTop: '1.35rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
            fontSize: '0.82rem',
            color: 'var(--text-muted)',
          }}
        >
          <span>Casablanca American School · National Honor Society</span>
          <div style={{ display: 'flex', gap: '1rem' }}>
            <a
              href="/terms"
              className="studio-btn-ghost"
              style={{ fontSize: '0.8rem', padding: '0.25rem 0.5rem', textDecoration: 'none' }}
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  onNavigate('terms');
                }
              }}
            >
              Terms of Use
            </a>
            <a
              href="/privacy"
              className="studio-btn-ghost"
              style={{ fontSize: '0.8rem', padding: '0.25rem 0.5rem', textDecoration: 'none' }}
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  onNavigate('privacy');
                }
              }}
            >
              Privacy Policy
            </a>
          </div>
        </footer>
      </main>
    </div>
  );
};
