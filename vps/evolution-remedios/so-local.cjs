// Carregado com NODE_OPTIONS=--require: todo servidor deste processo escuta só em 127.0.0.1,
// seja qual for o host que a Evolution pedir. Junto com o UFW, a porta não sai da VPS.
"use strict";
const net = require("net");
const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function (...args) {
  const a0 = args[0];
  if (typeof a0 === "number" || (typeof a0 === "string" && /^\d+$/.test(a0))) {
    if (typeof args[1] === "string") args[1] = "127.0.0.1";
    else args.splice(1, 0, "127.0.0.1");
  } else if (a0 && typeof a0 === "object" && !Array.isArray(a0) && "port" in a0) {
    args[0] = { ...a0, host: "127.0.0.1" };
  }
  return listen.apply(this, args);
};
