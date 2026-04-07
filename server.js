const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.use(express.static(__dirname));

let peers = new Map();

io.on("connection", (socket) => {
  console.log(`Client connected: ${socket.id}`);
  
  socket.on("signal", (data) => {
    console.log(`Forwarding signal: ${JSON.stringify(data).substring(0, 50)}...`);
    socket.broadcast.emit("signal", data);
  });

  socket.on("disconnect", () => {
    console.log(`Client disconnected: ${socket.id}`);
  });

  socket.on("error", (error) => {
    console.error(`Socket error: ${error}`);
  });
});

server.listen(3000, "0.0.0.0", () => {
  console.log("✅ Server running on http://localhost:3000");
  console.log("🌐 Access from phone: http://<YOUR_LAPTOP_IP>:3000");
});