/**
 * Home's setup row is in the page the server sends, drawn for someone new, so nothing moves when it is taken over in
 * the browser. Only the browser knows who has put it away, finished it or already added names. This runs in <head> with
 * the theme's script, before the first paint, and leaves what it found as words in `data-setup` on <html>. The rules
 * beside `[data-setup-if]` in globals.css then hide or show the parts of the first drawing that carry those words.
 *
 * The words, for whoever is here (the account's own values when signed in, else the browser's):
 * - away: "Hide this" was pressed. set-up: setup was finished. basics: finished, and has never traded.
 * - holds: something is owned here, so Home's first card has a figure. With it, holds-us: some of it is listed in the US, so
 *   the card keeps room for its chart; or holds-other: none of it is. row-2 to row-5: at least that many different names are
 *   owned, a row each on What moved your portfolio. holds-mixed: they are in more than one currency, so it names a rate.
 * - names: something is owned or watched here, so the row is closed. profile: goal and risk are answered here.
 * - finished: every step of a visitor's row is done.
 * - telegram-away: the Telegram card was closed.
 * - lists: setup kept a list of skipped questions. skip-<question>: that one was skipped. skipped: any of them was.
 *
 * With storage blocked there are no words, and the row stays as it was sent, which is also what the app then draws.
 * setup-first-draw.test.tsx holds this to what the app itself decides.
 */
export const SETUP_FIRST_DRAW_SCRIPT =
  '(function(){try{var L=localStorage,w=[],s="lyra.onboarding.summary",k=s,i,t,C={},A="",' +
  'g=function(x){try{return JSON.parse(L.getItem(x))}catch(e){return null}},' +
  'has=function(x){x=g(x);return Array.isArray(x)&&x.length>0};' +
  // The saved sign-in, whole or in parts, as lib/auth/saved-sign-in reads it. The code a sign-up under way keeps is not one.
  'document.cookie.split("; ").forEach(function(p){i=p.indexOf("=");t=p.slice(0,i);C[t]=p.slice(i+1);' +
  't=/^(sb-.+-auth-token)([.]0)?$/.exec(t);if(t)A=t[1]});' +
  // An account's answers are under its id. When the id cannot be read, no answers are used and the row is drawn as for someone new.
  'if(A){k="";try{t=C[A]||"";for(i=0;!C[A]&&C[A+"."+i];i++)t+=C[A+"."+i];t=decodeURIComponent(t);' +
  'if(t.indexOf("base64-")===0)t=atob(t.slice(7).replace(/-/g,"+").replace(/_/g,"/"));' +
  't=JSON.parse(t).user.id;if(t&&typeof t==="string")k=s+":"+t}catch(e){k=""}}' +
  'if(L.getItem(A?"lyra.setupChecklistDismissed":"lyra.gettingStartedDismissed")==="true")w.push("away");' +
  'if(L.getItem("lyra.telegramOffer.dismissed")==="1")w.push("telegram-away");' +
  'var h=has("lyra.portfolio.holdings"),v=has("lyra.watchlist.items"),a=k&&g(k);' +
  'if(h){var N={},K={},n=0,c=0;g("lyra.portfolio.holdings").forEach(function(x){x=String(x&&x.symbol).toUpperCase().trim();' +
  'if(!N[x]){N[x]=1;n++;x=x.indexOf(".")<0?"us":/[.]AX$/.test(x)?"au":"other";if(!K[x]){K[x]=1;c++}}});' +
  'w.push("holds",K.us?"holds-us":"holds-other");for(i=2;i<=n&&i<=5;i++)w.push("row-"+i);if(c>1)w.push("holds-mixed")}if(h||v)w.push("names");' +
  'if(a&&a.onboarded===true&&(a.tradedBefore==="yes"||a.tradedBefore==="no")){' +
  'var q=Array.isArray(a.skipped)?a.skipped:null,m=["profile","markets","strategy","capital"].filter(function(b){return q&&q.indexOf(b)>=0}),' +
  'p=!!(a.experienceLevel||a.riskComfort||a.tradedBefore==="no")&&m[0]!=="profile";' +
  'w.push("set-up");if(a.tradedBefore==="no")w.push("basics");if(q)w.push("lists");if(m.length)w.push("skipped");' +
  'm.forEach(function(b){w.push("skip-"+b)});if(p)w.push("profile");if(h&&v&&p&&!m.length)w.push("finished")}' +
  'if(w.length)document.documentElement.setAttribute("data-setup",w.join(" "))}catch(e){}})();';
