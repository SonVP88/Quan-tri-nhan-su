
export interface ParsedActionCard {
  type: string;
  title: string;
  description: string;
  payload: Record<string, unknown>;
}
