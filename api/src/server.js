import "dotenv/config";
import app from "./app.js";
import { startFiscalWorker } from "./modules/fiscal/nfce/fiscal.service.js";
const stopFiscalWorker = startFiscalWorker();

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0";

const server = app.listen(PORT, HOST, () => {
  console.log("");
  console.log("==========================================");
  console.log(`🐾 ${process.env.APP_NAME || "PET ERP API"}`);
  console.log("==========================================");
  console.log(`✅ Servidor online`);
  console.log(`🌐 http://${HOST}:${PORT}`);
  console.log(`❤️  http://${HOST}:${PORT}/api/health`);
  console.log(`🧪 Ambiente: ${process.env.NODE_ENV || "development"}`);
  console.log("==========================================");
  console.log("");
});

function shutdown(signal) {
  stopFiscalWorker();
  console.log(`\n${signal} recebido. Encerrando servidor...`);

  server.close(() => {
    console.log("✅ Servidor encerrado.");
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
