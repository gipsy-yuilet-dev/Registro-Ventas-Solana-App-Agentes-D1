import "dotenv/config";
import { Keypair } from "@solana/web3.js";
import { SolanaAgentKit, KeypairWallet } from "solana-agent-kit";
import { resumenNegocio } from "./plugins/registro-ventas/tools/resumenNegocio";

const wallet = new KeypairWallet(Keypair.generate(), process.env.RPC_URL!);
const agente = new SolanaAgentKit(wallet, process.env.RPC_URL!, {});

console.log(JSON.stringify(await resumenNegocio(agente), null, 2));