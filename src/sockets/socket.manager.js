const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");
const prisma = require("../config/db");
const env = require("../config/env");

let io = null;

const init = (httpServer) => {
  if (io) {
    console.warn("Socket.IO Server has already been initialized!");
    return io;
  }

  io = new Server(httpServer, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"],
    },
    pingTimeout: 60000,
  });

  io.use(async (socket, next) => {
    try {
      let token = null;

      if (socket.handshake.auth && socket.handshake.auth.token) {
        token = socket.handshake.auth.token;
      } else if (socket.handshake.headers.authorization) {
        const parts = socket.handshake.headers.authorization.split(" ");
        if (parts[0] === "Bearer") {
          token = parts[1];
        }
      }

      if (!token) {
        return next(new Error("Authentication error: No Bearer token provided in auth payload."));
      }

      const decoded = jwt.verify(token, env.JWT_SECRET);

      const user = await prisma.user.findUnique({
        where: { id: decoded.id },
      });

      if (!user) {
        return next(new Error("Authentication error: User account does not exist."));
      }

      const { password: _, ...safeUser } = user;
      socket.user = safeUser;

      return next();
    } catch (err) {
      console.error("Socket Connection authentication rejected:", err.message);
      return next(new Error("Authentication error: Invalid or expired access token."));
    }
  });

  io.on("connection", (socket) => {
    socket.on("join_wheel", (wheelId) => {
      if (!wheelId) return;
      socket.join(wheelId);
      
      socket.to(wheelId).emit("player_online", {
        userId: socket.user.id,
        username: socket.user.username,
      });
    });

    socket.on("leave_wheel", (wheelId) => {
      if (!wheelId) return;
      socket.leave(wheelId);
    });

    socket.on("disconnect", () => {
    });
  });

  console.log("Socket.IO Server initialized successfully.");
  return io;
};

const getIo = () => io;

const broadcastToRoom = (roomName, eventName, payload) => {
  if (!io) {
    console.warn("Cannot broadcast. Socket.IO server is not initialized!");
    return;
  }
  io.to(roomName).emit(eventName, payload);
};

const broadcastGlobal = (eventName, payload) => {
  if (!io) {
    console.warn("Cannot broadcast. Socket.IO server is not initialized!");
    return;
  }
  io.emit(eventName, payload);
};

module.exports = {
  init,
  getIo,
  broadcastToRoom,
  broadcastGlobal,
  get io() {
    return io;
  }
};

