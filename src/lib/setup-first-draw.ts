/**
 * Home's setup row is in the page the server sends, drawn for someone new, so nothing moves when it is taken over in
 * the browser. Only the browser knows who has put it away, finished it or already added names. This runs in <head> with
 * the theme's script, before the first paint, and leaves what it found as words in `data-setup` on <html>. The rules
 * beside `[data-setup-if]` in globals.css then hide or show the parts of the first drawing that carry those words.
 *
 * The words, for whoever is here (the account's own values when signed in, else the browser's):
 * - away: "Hide this" was pressed. set-up: setup was finished. basics: finished, and has never traded.
 * - names: something is owned or watched here, so the row is closed. profile: goal and risk are answered here.
 * - finished: every step of a visitor's row is done.
 * - lists: setup kept a list of skipped questions. skip-<question>: that one was skipped. skipped: any of them was.
 *
 * With storage blocked there are no words, and the row stays as it was sent, which is also what the app then draws.
 * setup-first-draw.test.tsx holds this to what the app itself decides.
 */
export const SETUP_FIRST_DRAW_SCRIPT =
  '(function(){try{var L=localStorage,w=[],s="lyra.onboarding.summary",k=s,i,n,' +
  'A=/(^|; )sb-[^=]*-auth-token/.test(document.cookie),' +
  'g=function(x){try{return JSON.parse(L.getItem(x))}catch(e){return null}},' +
  'has=function(x){x=g(x);return Array.isArray(x)&&x.length>0};' +
  // Signed in, the account's own values are under its id. Two accounts in one browser: neither is guessed.
  'if(A){k="";for(i=0;i<L.length;i++){n=L.key(i)||"";if(n.indexOf(s+":")===0){if(k){k="";break}k=n}}}' +
  'if(L.getItem(A?"lyra.setupChecklistDismissed":"lyra.gettingStartedDismissed")==="true")w.push("away");' +
  'var h=has("lyra.portfolio.holdings"),v=has("lyra.watchlist.items"),a=k&&g(k);' +
  'if(h||v)w.push("names");' +
  'if(a&&a.onboarded===true&&(a.tradedBefore==="yes"||a.tradedBefore==="no")){' +
  'var q=Array.isArray(a.skipped)?a.skipped:null,m=["profile","markets","strategy","capital"].filter(function(b){return q&&q.indexOf(b)>=0}),' +
  'p=!!(a.experienceLevel||a.riskComfort||a.tradedBefore==="no")&&m[0]!=="profile";' +
  'w.push("set-up");if(a.tradedBefore==="no")w.push("basics");if(q)w.push("lists");if(m.length)w.push("skipped");' +
  'm.forEach(function(b){w.push("skip-"+b)});if(p)w.push("profile");if(h&&v&&p&&!m.length)w.push("finished")}' +
  'if(w.length)document.documentElement.setAttribute("data-setup",w.join(" "))}catch(e){}})();';
