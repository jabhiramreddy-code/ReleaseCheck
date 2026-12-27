export type ReleaseStatus = 'planned' | 'ongoing' | 'done';

export interface StepDefinition {
  id: number;
  key: string;
  label: string;
}

export interface ReleaseStepState {
  id: number;
  key: string;
  label: string;
  completed: boolean;
}

export interface ReleaseRecord {
  id: string;
  name: string;
  date: string; // ISO YYYY-MM-DD
  status: ReleaseStatus;
  additionalInfo: string | null;
  completedStepIds: number[];
  completedMask: number;
  steps: ReleaseStepState[];
  completedCount: number;
  totalSteps: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateReleaseInput {
  name: string;
  date: string;
  additionalInfo?: string | null;
  completedStepIds?: number[];
}

export interface UpdateReleaseInput {
  name?: string;
  date?: string;
  additionalInfo?: string | null;
  completedStepIds?: number[];
}

export interface ToggleReleaseStepInput {
  releaseId: string;
  stepId: number;
  completed: boolean;
}
