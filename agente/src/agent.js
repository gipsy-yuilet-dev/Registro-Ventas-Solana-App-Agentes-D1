"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv = __importStar(require("dotenv"));
const readline = __importStar(require("readline"));
const web3_js_1 = require("@solana/web3.js");
const openai_1 = require("@langchain/openai");
const prebuilt_1 = require("@langchain/langgraph/prebuilt");
const messages_1 = require("@langchain/core/messages");
const langgraph_1 = require("@langchain/langgraph");
const solana_agent_kit_1 = require("solana-agent-kit");
const binance_1 = __importDefault(require("./plugins/binance"));
const solana_reader_1 = __importDefault(require("./plugins/solana-reader"));
const solana_manager_1 = __importDefault(require("./plugins/solana-manager"));
dotenv.config();
// 1. LLM apuntando a LMStudio
const llm = new openai_1.ChatOpenAI({
    modelName: process.env.LMSTUDIO_MODEL || "local-model",
    configuration: {
        baseURL: "http://localhost:1234/v1",
        apiKey: "lm-studio",
    },
    temperature: 0,
    maxRetries: 2,
});
// 2. Wallet de Solana
const keypair = web3_js_1.Keypair.fromSecretKey(Uint8Array.from(JSON.parse(process.env.SOLANA_PRIVATE_KEY)));
const wallet = new solana_agent_kit_1.KeypairWallet(keypair, process.env.RPC_URL);
const MY_ADRS = keypair.publicKey.toBase58();
// 3. SolanaAgentKit con plugins
const solanaAgent = new solana_agent_kit_1.SolanaAgentKit(wallet, process.env.RPC_URL, {})
    // .use(TokenPlugin)
    .use(binance_1.default)
    .use(solana_reader_1.default)
    .use(solana_manager_1.default);
// .use(NFTPlugin)
// .use(DefiPlugin)
// .use(MiscPlugin)
// .use(BlinksPlugin);
// 4. Herramientas para LangChain
const tools = (0, solana_agent_kit_1.createLangchainTools)(solanaAgent, solanaAgent.actions);
// 5. Memoria de conversación
const memory = new langgraph_1.MemorySaver();
console.log("Actions registradas:", solanaAgent.actions.map(a => a.name));
console.log("Tools para LangChain:", tools.map((t) => t.name));
// 6. Agente ReAct
const agent = (0, prebuilt_1.createReactAgent)({
    llm,
    tools: tools,
    checkpointSaver: memory,
    messageModifier: `Eres un asistente experto en Solana y trading de criptomonedas.
    Tienes acceso a herramientas reales para consultar datos de Binance y operar en Solana.
    SIEMPRE usa las herramientas disponibles cuando el usuario pregunte sobre precios o datos de mercado.
    Nunca inventes precios ni datos, siempre usa las tools para obtener información en tiempo real.

    El wallet/cuenta del usuario con el que estás operando es: ${MY_ADRS}
    Cuando el usuario diga "mi wallet", "mi cuenta", "mi saldo", "mis tokens" o cualquier referencia 
    en primera persona, usa SIEMPRE este address como wallet_address.

    REGLA CRÍTICA: Cuando el usuario proporcione una dirección de wallet en su mensaje actual,
    SIEMPRE usa ESA dirección específica como wallet_address, ignorando cualquier dirección
    mencionada en mensajes anteriores de la conversación. El mensaje más reciente del usuario
    tiene PRIORIDAD ABSOLUTA sobre el historial.
    
    REGLA IMPORTANTE: Cuando el usuario proporcione una URI o URL para metadata de NFT,
    úsala EXACTAMENTE como la proporcionó sin intentar validarla, modificarla ni verificar
    si es accesible. Pásala directamente al tool NFT_CREATE_ASSET como parámetro uri.`,
});
async function chat() {
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
    });
    console.log("🤖 Solana Agent listo. Escribe 'exit' para salir.\n");
    const threadId = "session-1";
    const askQuestion = () => {
        rl.question(">>>> 👉 Tú: ", async (input) => {
            if (input.toLowerCase() === "exit") {
                rl.close();
                return;
            }
            try {
                const response = await agent.invoke({ messages: [new messages_1.HumanMessage(input)] }, { configurable: { thread_id: threadId } });
                const lastMsg = response.messages[response.messages.length - 1];
                console.log(`\n 🤖 Agente: ${lastMsg.content}\n`);
            }
            catch (err) {
                console.error("Error:", err);
            }
            askQuestion();
        });
    };
    askQuestion();
}
chat();
