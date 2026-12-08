import React, { useState } from 'react';
import { ExecutiveDashboard } from '../../ExecutiveDashboard';
import { IndividualScreener } from './IndividualScreener';
import type { BatchResult } from '../../parser';
import { useAuth } from '../../context/AuthContext';

interface ScreenerViewProps {
  initialFile?: File | null;
  onInitialFileConsumed?: () => void;
}

export const ScreenerView: React.FC<ScreenerViewProps> = ({
  initialFile,
  onInitialFileConsumed,
}) => {
  const { isLeadership, isSupervisor } = useAuth();
  const canAuditBatch = Boolean(isLeadership || isSupervisor);
  const [batchResult, setBatchResult] = useState<BatchResult | null>(null);

  if (batchResult && (batchResult.students.length > 1 || (batchResult.totalStudents + batchResult.studentsSkipped) > 1)) {
    return (
      <div style={{ paddingBottom: '2.5rem' }}>
        <ExecutiveDashboard
          result={batchResult}
          onReset={() => setBatchResult(null)}
        />
      </div>
    );
  }

  return (
    <div style={{ paddingBottom: '2.5rem' }}>
      <IndividualScreener
        canAuditBatch={canAuditBatch}
        onBatchDetected={(res) => setBatchResult(res)}
        initialFile={initialFile}
        onInitialFileConsumed={onInitialFileConsumed}
      />
    </div>
  );
};
