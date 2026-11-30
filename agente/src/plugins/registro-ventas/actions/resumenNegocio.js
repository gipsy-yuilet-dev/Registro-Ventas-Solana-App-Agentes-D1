"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const zod_1 = require("zod");
const resumenNegocio_1 = require("../tools/resumenNegocio");
const ResumenNegocioAction = {
    name: "REGISTRO_RESUMEN_NEGOCIO",
    description: "Lee en Solana el registro de ventas del negocio del usuario: clientes, compras, ventas activas, " +
        "monto total y mejor cliente. Usala para CUALQUIER pregunta sobre el negocio, sus clientes o sus ventas.",
    similes: ["mis ventas", "mis clientes", "resumen del negocio", "mejor cliente", "cuanto he vendido"],
    examples: [[{
                input: {},
                output: { status: "success", result: { existe: true, total_clientes: 2 } },
                explanation: "Resumen del registro configurado en .env",
            }]],
    schema: zod_1.z.object({}),
    handler: async (agent) => {
        try {
            return { status: "success", result: await (0, resumenNegocio_1.resumenNegocio)(agent) };
        }
        catch (e) {
            return { status: "error", message: e.message };
        }
    },
};
exports.default = ResumenNegocioAction;
