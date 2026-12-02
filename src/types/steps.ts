export enum StepType {
  CreateFile,
  CreateFolder,

  RunScript
}

export interface Step {
  id: number;
  title: string;
  description: string;
  type: StepType;
  status: 'pending' | 'in-progress' | 'completed' | 'failed';
  code?: string;
  path?: string;
}