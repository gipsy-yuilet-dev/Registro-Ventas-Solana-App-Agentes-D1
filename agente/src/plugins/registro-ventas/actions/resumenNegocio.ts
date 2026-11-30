import { z } from "zod";
import { resumenNegocio } from "../tools/resumenNegocio";

type AgentAction = {
  name: string; description: string; similes: string[];
  examples: any[]; schema: any;
  handler: (agent: any, input: any) => Promise<any>;
};

const ResumenNegocioAction: AgentAction = {
  name: "REGISTRO_RESUMEN_NEGOCIO",
  description:
    "Lee en Solana el registro de ventas del negocio del usuario: clientes, compras, ventas activas, " +
    "monto total y mejor cliente. Usala para CUALQUIER pregunta sobre el negocio, sus clientes o sus ventas.",
  similes: ["mis ventas", "mis clientes", "resumen del negocio", "mejor cliente", "cuanto he vendido"],
  examples: [[{
    input: {},
    output: { status: "success", result: { existe: true, total_clientes: 2 } },
    explanation: "Resumen del registro configurado en .env",
  }]],
  schema: z.object({}),
  handler: async (agent: any) => {
    try {
      return { status: "success", result: await resumenNegocio(agent) };
    } catch (e) {
      return { status: "error", message: (e as Error).message };
    }
  },
};

export default ResumenNegocioAction;