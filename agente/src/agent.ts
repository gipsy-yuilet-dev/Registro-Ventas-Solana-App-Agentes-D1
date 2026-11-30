import "dotenv/config";
import * as readline from "readline";
import { Keypair } from "@solana/web3.js";
import { ChatOpenAI } from "@langchain/openai";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { HumanMessage } from "@langchain/core/messages";
import { MemorySaver } from "@langchain/langgraph";
import { SolanaAgentKit, createLangchainTools, KeypairWallet } from "solana-agent-kit";
import RegistroVentasPlugin from "./plugins/registro-ventas";

const llm = new ChatOpenAI({
  model: process.env.LLM_MODEL || "qwen2.5-7b-instruct",
  configuration: {
    baseURL: process.env.LLM_BASE_URL || "http://localhost:1234/v1",
    apiKey: process.env.LLM_API_KEY || "lm-studio",
  },
  temperature: 0,
});

const wallet = new KeypairWallet(Keypair.generate(), process.env.RPC_URL!);

const solanaAgent = new SolanaAgentKit(wallet, process.env.RPC_URL!, {}).use(RegistroVentasPlugin);
const tools = createLangchainTools(solanaAgent, solanaAgent.actions);

const agent = createReactAgent({
  llm,
  tools: tools as any,
  checkpointSaver: new MemorySaver(),
  messageModifier: `Eres el asistente del negocio "${process.env.NEGOCIO}" registrado en Solana.
Para cualquier pregunta sobre el negocio, sus clientes o sus ventas usa SIEMPRE la herramienta
REGISTRO_RESUMEN_NEGOCIO y responde solo con los datos que devuelva. Nunca inventes datos.
Si la herramienta indica que el registro no existe, dilo y muestra el motivo.
Responde en espanol, breve, y menciona la direccion de la cuenta cuando sea relevante.`,
});

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: ">>>> 👉 Tú: " });
console.log(`🤖 Agente de "${process.env.NEGOCIO}" listo. Escribe 'exit' para salir.\n`);
rl.prompt();

for await (const input of rl) {
  if (input.toLowerCase() === "exit") break;
  try {
    const r = await agent.invoke(
      { messages: [new HumanMessage(input)] },
      { configurable: { thread_id: "sesion-1" } }
    );
    console.log(`\n🤖 Agente: ${r.messages[r.messages.length - 1].content}\n`);
  } catch (err) {
    console.error("Error:", err);
  }
  rl.prompt();
}

rl.close();
