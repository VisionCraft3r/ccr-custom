export interface ITool {
  name: string;
  description: string;
  input_schema: any;

  handler: (args: any, context: any) => Promise<string>;
}

export interface IAgent {
  name: string;

  tools: Map<string, ITool>;

  shouldHandle: (req: any, config: any) => boolean;

  reqHandler: (req: any, reply: any, config: any) => Promise<boolean>;

  resHandler?: (payload: any, config: any) => void;
}
