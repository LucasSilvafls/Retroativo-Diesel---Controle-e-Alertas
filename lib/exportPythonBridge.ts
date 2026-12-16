import { execFile } from 'child_process';
import path from 'path';
import fs from 'fs';

export interface PythonExportOptions {
  baseP0?: number;
  cliente?: string;
  fase?: string;
  threshold?: number;
  semanas?: any[];
}

/**
 * Tenta executar o gerador openpyxl nativo em Python para criar o workbook com gráficos nativos LineChart.
 * Retorna o Buffer do arquivo XLSX ou null se Python não estiver disponível no ambiente.
 */
export async function generateExcelWithOpenpyxl(options: PythonExportOptions = {}): Promise<Buffer | null> {
  return new Promise((resolve) => {
    try {
      const scriptPath = path.resolve(process.cwd(), 'engine', 'export_excel_openpyxl.py');
      if (!fs.existsSync(scriptPath)) {
        console.warn('[Python Bridge] Script não encontrado em:', scriptPath);
        return resolve(null);
      }

      const args = [scriptPath, '--stdout'];
      if (options.baseP0 !== undefined) {
        args.push('--base-p0', String(options.baseP0));
      }
      if (options.cliente) {
        args.push('--cliente', options.cliente);
      }
      if (options.fase) {
        args.push('--fase', options.fase);
      }
      if (options.threshold !== undefined) {
        args.push('--threshold', String(options.threshold));
      }

      if (options.semanas && options.semanas.length > 0) {
        // Enviar semanas personalizadas via JSON inline
        const jsonPayload = JSON.stringify({ semanas: options.semanas });
        args.push('--input-json', jsonPayload);
      }

      // Executa python usando 15MB de buffer máximo
      execFile('python', args, { maxBuffer: 15 * 1024 * 1024, encoding: 'buffer' }, (err, stdout, stderr) => {
        if (err) {
          console.warn('[Python Bridge] Execução do openpyxl falhou:', err.message);
          if (stderr) {
            console.warn('[Python Bridge] Stderr:', stderr.toString());
          }
          return resolve(null);
        }

        if (!stdout || stdout.length < 100) {
          console.warn('[Python Bridge] Buffer retornado vazio ou inválido');
          return resolve(null);
        }

        // Validação se o buffer começa com a assinatura ZIP/XLSX (0x50 0x4B)
        if (stdout[0] === 0x50 && stdout[1] === 0x4b) {
          return resolve(stdout);
        }

        console.warn('[Python Bridge] Saída não corresponde a um arquivo XLSX válido');
        return resolve(null);
      });
    } catch (e: any) {
      console.warn('[Python Bridge] Erro geral ao disparar Python:', e?.message || e);
      return resolve(null);
    }
  });
}
