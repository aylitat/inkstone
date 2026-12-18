import { docxToMarkdown, isDocxFile } from '../editor/doc-paste';
import { useNotes } from '../store/notes';
import { useUi } from '../store/ui';
import { t } from './i18n';

/** Converts each imported Word document into a new note titled after its file name. */
export async function importDocxFiles(files: File[], folderId: string | null): Promise<number> {
    const docs = files.filter(isDocxFile);
    let created = 0;
    for (const file of docs) {
        try {
            const content = await docxToMarkdown(await file.arrayBuffer());
            const title = file.name.replace(/\.docx$/i, '');
            const id = await useNotes.getState().createNote({ title, content, folderId, open: created === 0 });
            if (id) created++;
        }
        catch {
        }
    }
    if (created)
        useUi.getState().toast({ title: t("sidebar.docx_imported_value0", { value0: created }) });
    else if (docs.length)
        useUi.getState().toast({ title: t("sidebar.docx_import_failed"), tone: 'danger' });
    return created;
}
