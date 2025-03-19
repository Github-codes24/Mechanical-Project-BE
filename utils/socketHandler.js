const activeUsers = new Map(); 
 
const socketHandler = (io) => {
  io.on("connection", (socket) => {
    console.log(`User connected: ${socket.id}`);
 
    // user socket ID
    socket.on("registerUser", (userId) => {
      activeUsers.set(userId, socket.id);
      console.log(`User ${userId} registered with socket ID ${socket.id}`);
    });
 
    //user disconnect
    socket.on("disconnect", () => {
      const userId = [...activeUsers.entries()].find(([_, id]) => id === socket.id)?.[0];
      if (userId) {
        activeUsers.delete(userId);
        console.log(`User ${userId} disconnected`);
      }
    });
  });
};
 
//emitNotification
const emitNotification = (userIds, notificationData) => {
  userIds.forEach((userId) => {
    const socketId = activeUsers.get(userId);
    if (socketId) {
      io.to(socketId).emit("newNotification", notificationData);
    }
  });
};
 
module.exports = { socketHandler, emitNotification };