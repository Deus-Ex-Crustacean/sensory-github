export interface CortexEvent {
  source: string;
  type: string;
  timestamp: number;
  resources: Record<string, string>;
  payload: Record<string, unknown>;
}

export interface Adapter {
  name: string;
  validate(req: Request, config: Record<string, unknown>): Promise<boolean>;
  normalize(req: Request, config: Record<string, unknown>): Promise<CortexEvent[]>;
}
