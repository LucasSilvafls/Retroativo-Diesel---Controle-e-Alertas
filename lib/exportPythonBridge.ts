import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

export interface PythonExportOptions {
  baseP0?: number;
  cliente?: string;
  fase?: string;
  threshold?: number;
  semanas?: unknown[];
  semanasTl?: unknown[];
}

const MAX_STDIN_JSON_BYTES = 2 * 1024 * 1024; // 2 MB teto anti-DoS
const MAX_STDOUT_BYTES = 15 * 1024 * 1024; // 15 MB teto buffer XLSX
const PYTHON_TIMEOUT_MS = 12_000; // 12s timeout estrito contra zombie processes

/**
 * Executa o gerador openpyxl nativo em Python enviando dados via STDIN (sem argumentos longos na CLI)
 * e com timeout estrito contra processos zumbis.
 */
export async function generateExcelWithOpenpyxl(
  options: PythonExportOptions = {}
): Promise<Buffer | null> {
  return new Promise((resolve) => {
    try {
      const scriptPath = path.resolve(process.cwd(), 'engine', 'export_excel_openpyxl.py');
      if (!fs.existsSync(scriptPath)) {
        return resolve(null);
      }

      const payloadObj = {
        base_p0: options.baseP0 ?? 5.96,
        cliente: String(options.cliente ?? 'CASAGRANDE').slice(0, 120),
        fase: String(options.fase ?? 'Vigente').slice(0, 120),
        threshold: options.threshold ?? 8.0,
        ...(Array.isArray(options.semanas) && options.semanas.length > 0
          ? { semanas: options.semanas.slice(0, 300) }
          : {}),
        ...(Array.isArray(options.semanasTl) && options.semanasTl.length > 0
          ? { semanas_tl: options.semanasTl.slice(0, 300) }
          : {}),
      };

      const stdinPayload = Buffer.from(JSON.stringify(payloadObj), 'utf8');
      if (stdinPayload.length > MAX_STDIN_JSON_BYTES) {
        console.warn('[Python Bridge] Payload JSON excedeu limite seguro de 2MB');
        return resolve(null);
      }

      const child = spawn('python', [scriptPath, '--stdout', '--stdin-json'], {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      });

      let settled = false;
      let totalBytes = 0;
      const chunks: Buffer[] = [];

      const finish = (result: Buffer | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(result);
      };

      const timer = setTimeout(() => {
        console.warn('[Python Bridge] Timeout excedido (12s); encerrando processo Python.');
        try {
          child.kill('SIGKILL');
        } catch {
          // Ignore kill errors
        }
        finish(null);
      }, PYTHON_TIMEOUT_MS);

      child.stdout.on('data', (chunk: Buffer) => {
        totalBytes += chunk.length;
        if (totalBytes > MAX_STDOUT_BYTES) {
          try {
            child.kill('SIGKILL');
          } catch {
            // Ignore
          }
          finish(null);
          return;
        }
        chunks.push(chunk);
      });

      child.on('error', () => {
        finish(null);
      });

      child.on('close', (code) => {
        if (code !== 0 || chunks.length === 0) {
          finish(null);
          return;
        }
        const out = Buffer.concat(chunks);
        if (out.length >= 100 && out[0] === 0x50 && out[1] === 0x4b) {
          finish(out);
          return;
        }
        finish(null);
      });

      child.stdin.on('error', () => {
        // Ignora EPIPE caso python não esteja disponível no ambiente serverless
      });
      child.stdin.end(stdinPayload);
    } catch {
      return resolve(null);
    }
  });
}
