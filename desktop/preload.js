const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("soalinDesktop", {
  isDesktop: true,
  platform: process.platform,
});
