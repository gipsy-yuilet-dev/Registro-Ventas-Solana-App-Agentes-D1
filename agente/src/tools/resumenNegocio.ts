import { address, createSolanaRpc } from "@solana/kit";
import { SolanaAgentKit } from "solana-agent-kit";
import {
  fetchMaybeRegistro,
  fetchAllCliente,
  fetchAllVenta,
} from "../../../../../clients/js/src/generated";
import { pdaRegistro } from "../../../../../src/solana/pdas";

export async function resumenNegocio(agent: SolanaAgentKit) {
  const negocio = process.env.NEGOCIO;
  const owner = process.env.OWNER;

  if (!negocio || !owner) {
    return {
      existe: false,
      motivo: "Faltan las variables de entorno NEGOCIO o OWNER en agente/.env",
    };
  }

  const rpc = createSolanaRpc(agent.connection.rpcEndpoint);

  // Reutiliza la derivación de PDA del proyecto para evitar duplicar seeds
  const direccion = pdaRegistro(negocio, address(owner));
  const registro = await fetchMaybeRegistro(rpc, direccion);

  if (!registro.exists) {
    return {
      existe: false,
      motivo: `No existe el registro "${negocio}" para la wallet ${owner}`,
    };
  }

  const cuentasCliente = await fetchAllCliente(rpc, registro.data.clientes);
  const clientes = await Promise.all(
    cuentasCliente.map(async (c) => {
      const ventas = await fetchAllVenta(rpc, c.data.historial);
      return {
        id: c.data.idCliente,
        nombre: c.data.nombre,
        compras: c.data.compras,
        direccion: c.address,
        ventas: ventas.map((v) => ({
          sku: v.data.sku,
          descripcion: v.data.descripcion,
          monto: v.data.monto,
        })),
      };
    })
  );

  const ventas = clientes.flatMap((c) => c.ventas);
  const mejor = [...clientes].sort((a, b) => b.compras - a.compras)[0];

  return {
    existe: true,
    negocio: registro.data.nombreNegocio,
    direccion,
    total_clientes: clientes.length,
    total_ventas_activas: ventas.length,
    monto_total: ventas.reduce((suma, v) => suma + v.monto, 0),
    mejor_cliente: mejor
      ? { id: mejor.id, nombre: mejor.nombre, compras: mejor.compras }
      : null,
    clientes,
  };
}