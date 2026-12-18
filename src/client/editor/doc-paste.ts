import TurndownService from 'turndown';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Returns true when a pasted/dropped file is a Word .docx document (MIME type or extension). */
export function isDocxFile(file: File): boolean {
    return file.type === DOCX_MIME || /\.docx$/i.test(file.name);
}

/** Builds a turndown instance with GFM table and strikethrough rules so Word formatting survives the HTML → Markdown step. */
function createTurndown(): TurndownService {
    const service = new TurndownService({
        headingStyle: 'atx',
        codeBlockStyle: 'fenced',
        fence: '```',
        bulletListMarker: '-',
        emDelimiter: '*',
        strongDelimiter: '**',
    });
    service.addRule('strikethrough', {
        filter: (node) => node.nodeName === 'S' || node.nodeName === 'DEL' || node.nodeName === 'STRIKE',
        replacement: (content) => (content ? `~~${content}~~` : ''),
    });
    service.addRule('gfmTable', {
        filter: 'table',
        replacement: (_content, node) => tableToMarkdown(node as HTMLElement),
    });
    return service;
}

/** Converts an HTML table element into a GFM pipe table, escaping cell pipes to keep the table valid. */
function tableToMarkdown(node: HTMLElement): string {
    const rows = Array.from(node.querySelectorAll('tr'));
    if (!rows.length)
        return '';
    const cells = (row: Element) => Array.from(row.querySelectorAll('th, td'))
        .map((cell) => (cell.textContent ?? '').trim().replace(/\|/g, '\\|'));
    const header = cells(rows[0]!);
    if (!header.length)
        return '';
    const lines = [
        `| ${header.join(' | ')} |`,
        `| ${header.map(() => '---').join(' | ')} |`,
        ...rows.slice(1).map((row) => `| ${cells(row).join(' | ')} |`),
    ];
    return `\n\n${lines.join('\n')}\n\n`;
}

/** Converts a Word .docx ArrayBuffer to Markdown via mammoth (docx → HTML) then turndown (HTML → Markdown). */
export async function docxToMarkdown(arrayBuffer: ArrayBuffer): Promise<string> {
    const mammoth = (await import('mammoth')).default;
    const { value: html } = await mammoth.convertToHtml({ arrayBuffer });
    return createTurndown().turndown(html).trim();
}
