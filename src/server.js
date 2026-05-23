const env = require("./config/env");
const http = require("http");
const app = require("./app");
const socketManager = require("./sockets/socket.manager");

const server = http.createServer(app);

socketManager.init(server);

server.listen(env.PORT, () => {
  console.log(`===================================================`);
  console.log(`SERVER RUNNING IN [${env.NODE_ENV}] MODE`);
  console.log(`Listening on Port: http://localhost:${env.PORT}`);
  console.log(`===================================================`);
});

const gracefulShutdown = (signal) => {
  console.log(`\nReceived ${signal}. Starting graceful shutdown...`);

  server.close(async () => {
    console.log("HTTP Server closed.");
    
    try {
      const prisma = require("./config/db");
      await prisma.$disconnect();
      console.log("Prisma database connection closed.");
    } catch (err) {
      console.error("Error during database disconnect:", err.message);
    }
    
    try {
      if (socketManager.io) {
        socketManager.io.close();
        console.log("Socket.IO Server closed.");
      }
    } catch (err) {
      console.error("Error during Socket.IO closure:", err.message);
    }
    
    console.log("Graceful shutdown completed. Exiting process.");
    process.exit(0);
  });

  setTimeout(() => {
    console.error("Forcefully shutting down because graceful shutdown timed out.");
    process.exit(1);
  }, 10000);
};

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

process.on("uncaughtException", (err) => {
  console.error("UNCAUGHT EXCEPTION! Shutting down server...", err);
  process.exit(1);
});

process.on("unhandledRejection", (reason, promise) => {
  console.error("UNHANDLED REJECTION! Shutting down server...", reason);
  process.exit(1);
});