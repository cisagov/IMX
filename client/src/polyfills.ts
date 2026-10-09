import "@angular/localize/init";
import "zone.js";
import { Buffer } from "buffer";

// Browser libraries expecting Node globals use the reviewed Buffer shim.
Object.assign(window, { global: window, Buffer });
