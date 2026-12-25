import { handle } from './handler.js';
Deno.serve((req) => handle(req, Deno.env.toObject()));
