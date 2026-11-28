export type ProcessingStatus = 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export interface ProcessingJobSummary {
  id: string;
  status: ProcessingStatus;
  progress: number;
}
