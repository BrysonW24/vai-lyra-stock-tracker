/** What leaves the browser when a Solo reader keeps a trade log. Said wherever the log is described. */
export const SOLO_TRADE_SENT =
  "To price a trade, Lyra's server is sent the ticker. A trade you log in the chat is sent to Lyra's server, where code tries to read it. If it can, the trade goes to an AI model only if you use your own key or turn on Include my portfolio. Anything else you type in the chat, including a trade the code cannot read, is a message to the AI.";
