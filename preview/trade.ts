import { fillRows, loadTradeCss } from "./realRows";

// A live row with the site's own CSS and our marks on it, so placement can be
// checked without the trade site, which blocks automated browsers.
loadTradeCss(document);
const host = document.getElementById("rows");
if (host) fillRows(host, "poe1", "Standard");
