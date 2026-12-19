/**
 * Note-adjacent image storage and configurable image link syntax:
 * - getNoteAssetFolderPath / getNoteRelativePath / encodePathForMarkdownLink
 * - ImageImporter link styles (wikilink default, markdown option)
 * - asset folder creation only on write, reuse at the note-adjacent path
 */
import {
    ImageImporter,
    encodePathForMarkdownLink,
    getNoteAssetFolderPath,
    getNoteImageFolderPath,
    getNoteRelativePath,
    sanitizePathSegment,
    buildImageMarker,
} from '../../src/services/image-importer';
import { buildImageToken } from '../../src/diff/diff-engine';
import { ConfluenceApiClient } from '../../src/api/confluence-client';
import { ImageLinkStyle, RemoteImageRef } from '../../src/models';
import { TFile } from '../mocks/obsidian';

jest.mock('../../src/api/confluence-client');

const BASE = 'https://example.atlassian.net';
const mockLogger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() } as never;

function ref(partial: Partial<RemoteImageRef>): RemoteImageRef {
    return { token: '%%CFIMG-abc-0%%', kind: 'attachment', alt: '', ...partial };
}

function makeApp() {
    const files = new Map<string, TFile>();
    const folders = new Set<string>();
    return {
        vault: {
            createBinary: jest.fn().mockImplementation(async (path: string) => {
                const f = new TFile();
                f.path = path;
                files.set(path, f);
                return f;
            }),
            createFolder: jest.fn().mockImplementation(async (path: string) => {
                folders.add(path);
            }),
            getAbstractFileByPath: jest.fn().mockImplementation((p: string) =>
                files.get(p) ?? (folders.has(p) ? { path: p } : null)
            ),
        },
        fileManager: {
            trashFile: jest.fn().mockResolvedValue(undefined),
        },
        __files: files,
        __folders: folders,
    };
}

function makeClient() {
    return {
        getBaseUrl: () => BASE,
        getAttachmentDownloadLinks: jest.fn().mockResolvedValue(
            new Map([['diagram.png', { download: '/download/attachments/12345/diagram.png', version: 1 }]])
        ),
        downloadBinary: jest.fn().mockResolvedValue({
            data: new ArrayBuffer(256),
            contentType: 'image/png',
        }),
    } as unknown as ConfluenceApiClient;
}

describe('getNoteAssetFolderPath', () => {
    test('root note uses "<basename>.assets" next to the note', () => {
        expect(getNoteAssetFolderPath('My Note.md')).toBe('My Note.assets');
    });

    test('nested note uses the same folder as the note', () => {
        expect(getNoteAssetFolderPath('folder/My Note.md')).toBe('folder/My Note.assets');
        expect(getNoteAssetFolderPath('a/b/c/Note.md')).toBe('a/b/c/Note.assets');
    });

    test('preserves Unicode and spaces', () => {
        expect(getNoteAssetFolderPath('專案/會議記錄 2026.md')).toBe('專案/會議記錄 2026.assets');
        expect(getNoteAssetFolderPath('folder/日本語 ノート.md')).toBe('folder/日本語 ノート.assets');
    });

    test('replaces only illegal path characters', () => {
        expect(getNoteAssetFolderPath('folder/My:Note?*.md')).toBe('folder/My_Note__.assets');
        expect(getNoteAssetFolderPath('folder/a<b>c"d|e.md')).toBe('folder/a_b_c_d_e.assets');
    });

    test('note names without .md extension are handled', () => {
        expect(getNoteAssetFolderPath('folder/Note')).toBe('folder/Note.assets');
        expect(getNoteAssetFolderPath('Note')).toBe('Note.assets');
    });

    test('never traverses outside the note folder', () => {
        expect(getNoteAssetFolderPath('../evil.md')).toBe('evil.assets');
        expect(getNoteAssetFolderPath('folder/../evil.md')).toBe('folder/evil.assets');
        expect(getNoteAssetFolderPath('folder/..md')).toBe('folder/note.assets');
        expect(getNoteAssetFolderPath('folder/.md')).toBe('folder/note.assets');
        expect(getNoteAssetFolderPath('..')).toBe('note.assets');
        expect(getNoteAssetFolderPath('')).toBe('note.assets');
        const result = getNoteAssetFolderPath('folder/Note.md');
        expect(result).not.toContain('..');
    });

    test('Windows-style separators are normalized', () => {
        expect(getNoteAssetFolderPath('folder\\Note.md')).toBe('folder/Note.assets');
    });
});

describe('sanitizePathSegment (character-code sanitizer)', () => {
    test('replaces every platform-illegal character with an underscore', () => {
        expect(sanitizePathSegment('a<b>c:d"e/f\\g|h?i*j')).toBe('a_b_c_d_e_f_g_h_i_j');
    });

    test('replaces C0 control characters and DEL', () => {
        const input = 'a\u0000b\u0007c\u001fd\u007fe';
        expect(sanitizePathSegment(input)).toBe('a_b_c_d_e');
        expect(sanitizePathSegment('\u0009')).toBe('_');
        expect(sanitizePathSegment('\u000a')).toBe('_');
    });

    test('keeps Unicode, spaces, and ordinary punctuation intact', () => {
        expect(sanitizePathSegment('會議 記錄 2026 (v2).md')).toBe('會議 記錄 2026 (v2).md');
        expect(sanitizePathSegment('note+name~1&2.md')).toBe('note+name~1&2.md');
        expect(sanitizePathSegment('')).toBe('');
    });

    test('does not treat printable characters near the control range as illegal', () => {
        // 0x20 (space) and 0x7e (~) bound the C0/DEL ranges and must survive.
        expect(sanitizePathSegment(' ~!')).toBe(' ~!');
    });
});

describe('getNoteImageFolderPath (folder mode)', () => {
    test('default mode (false) returns the note folder, images sit beside the note', () => {
        expect(getNoteImageFolderPath('My Note.md')).toBe('');
        expect(getNoteImageFolderPath('folder/My Note.md')).toBe('folder');
        expect(getNoteImageFolderPath('a/b/Note.md', false)).toBe('a/b');
    });

    test('assets mode (true) returns the <note>.assets folder', () => {
        expect(getNoteImageFolderPath('My Note.md', true)).toBe('My Note.assets');
        expect(getNoteImageFolderPath('folder/My Note.md', true)).toBe('folder/My Note.assets');
        expect(getNoteImageFolderPath('a/b/Note.md', true)).toBe('a/b/Note.assets');
        expect(getNoteAssetFolderPath('folder/My Note.md')).toBe('folder/My Note.assets');
    });

    test('Unicode and spaces preserved; illegal characters only matter in assets mode', () => {
        expect(getNoteImageFolderPath('專案/會議記錄 2026.md', true)).toBe('專案/會議記錄 2026.assets');
        expect(getNoteImageFolderPath('folder/My:Note?*.md', true)).toBe('folder/My_Note__.assets');
        expect(getNoteImageFolderPath('folder/My:Note?*.md', false)).toBe('folder');
    });

    test('traversal segments are dropped in both modes', () => {
        expect(getNoteImageFolderPath('../evil.md', true)).toBe('evil.assets');
        expect(getNoteImageFolderPath('folder/../evil.md', true)).toBe('folder/evil.assets');
        expect(getNoteImageFolderPath('../evil.md', false)).toBe('');
        expect(getNoteImageFolderPath('folder/../evil.md', false)).toBe('folder');
    });
});

describe('getNoteRelativePath', () => {
    test('assets in the note folder become note-relative paths', () => {
        expect(getNoteRelativePath('folder/sub/Note.md', 'folder/sub/Note.assets/x.png'))
            .toBe('Note.assets/x.png');
    });

    test('root note keeps the assets folder prefix', () => {
        expect(getNoteRelativePath('Note.md', 'Note.assets/x.png')).toBe('Note.assets/x.png');
    });

    test('target outside the note folder falls back to the vault path', () => {
        expect(getNoteRelativePath('folder/Note.md', 'other/x.png')).toBe('other/x.png');
    });
});

describe('encodePathForMarkdownLink', () => {
    test('percent-encodes spaces, parentheses, and non-ASCII, keeping slashes', () => {
        expect(encodePathForMarkdownLink('My Note.assets/a (1).png'))
            .toBe('My%20Note.assets/a%20%281%29.png');
        expect(encodePathForMarkdownLink('專案/圖 1.png')).toBe(
            '%E5%B0%88%E6%A1%88/%E5%9C%96%201.png'
        );
    });
});

describe('ImageImporter link styles and storage modes', () => {
    beforeEach(() => jest.clearAllMocks());

    function makeImporter(
        app: ReturnType<typeof makeApp>,
        style?: ImageLinkStyle,
        useImageAssetFolder?: boolean
    ) {
        const options: { imageLinkStyle?: ImageLinkStyle; useImageAssetFolder?: boolean } = {};
        if (style) options.imageLinkStyle = style;
        if (useImageAssetFolder !== undefined) options.useImageAssetFolder = useImageAssetFolder;
        return new ImageImporter(app as never, makeClient(), mockLogger, options);
    }

    test('default (unset) saves beside the note and uses wiki links', async () => {
        const app = makeApp();
        const importer = makeImporter(app);
        const summary = await importer.downloadAll(
            '12345',
            [ref({ filename: 'diagram.png', token: buildImageToken('w', 0) })],
            'folder/My Note.md'
        );
        await importer.writeBuffers(summary, 'folder/My Note.md');

        const path = (app.vault.createBinary as jest.Mock).mock.calls[0][0] as string;
        expect(path).toMatch(/^folder\/confluence-12345-[0-9a-f]{12}\.png$/);
        expect(path).not.toContain('.assets');
        expect(app.vault.createFolder).not.toHaveBeenCalledWith(expect.stringContaining('.assets'));
        expect(summary.outcomes[0].replacement).toMatch(
            /^!\[\[folder\/confluence-12345-[0-9a-f]{12}\.png\]\] <!-- confluence-import-image:[0-9a-f]{16} -->$/
        );
    });

    test('assets mode writes into <note>.assets and creates the folder on write only', async () => {
        const app = makeApp();
        const importer = makeImporter(app, 'wikilink', true);
        const summary = await importer.downloadAll(
            '12345',
            [ref({ filename: 'diagram.png', token: buildImageToken('a', 0) })],
            'folder/My Note.md'
        );
        expect(app.vault.createFolder).not.toHaveBeenCalled();

        await importer.writeBuffers(summary, 'folder/My Note.md');
        expect(app.vault.createFolder).toHaveBeenCalledWith('folder/My Note.assets');
        const path = (app.vault.createBinary as jest.Mock).mock.calls[0][0] as string;
        expect(path).toMatch(/^folder\/My Note\.assets\/confluence-12345-[0-9a-f]{12}\.png$/);
    });

    test('root note: beside-note mode writes at vault root, assets mode in <note>.assets', async () => {
        const rootApp = makeApp();
        const rootImporter = makeImporter(rootApp);
        const rootSummary = await rootImporter.downloadAll(
            '12345',
            [ref({ filename: 'diagram.png', token: buildImageToken('root', 0) })],
            'My Note.md'
        );
        await rootImporter.writeBuffers(rootSummary, 'My Note.md');
        const rootPath = (rootApp.vault.createBinary as jest.Mock).mock.calls[0][0] as string;
        expect(rootPath).toMatch(/^confluence-12345-[0-9a-f]{12}\.png$/);
        expect(rootApp.vault.createFolder).not.toHaveBeenCalled();
        expect(rootSummary.outcomes[0].replacement).toMatch(
            /^!\[\[confluence-12345-[0-9a-f]{12}\.png\]\] <!-- confluence-import-image:[0-9a-f]{16} -->$/
        );

        const assetsApp = makeApp();
        const assetsImporter = makeImporter(assetsApp, 'wikilink', true);
        const assetsSummary = await assetsImporter.downloadAll(
            '12345',
            [ref({ filename: 'diagram.png', token: buildImageToken('root2', 0) })],
            'My Note.md'
        );
        await assetsImporter.writeBuffers(assetsSummary, 'My Note.md');
        expect(assetsApp.vault.createFolder).toHaveBeenCalledWith('My Note.assets');
        expect(assetsSummary.outcomes[0].replacement).toMatch(
            /^!\[\[My Note\.assets\/confluence-12345-[0-9a-f]{12}\.png\]\] <!-- confluence-import-image:[0-9a-f]{16} -->$/
        );
    });

    test('wikilink width uses "|width" and keeps the identity marker (both modes)', async () => {
        for (const useAssets of [false, true]) {
            const app = makeApp();
            const importer = makeImporter(app, 'wikilink', useAssets);
            const summary = await importer.downloadAll(
                '12345',
                [ref({ filename: 'diagram.png', token: buildImageToken(`ww-${useAssets}`, 0), width: 300 })],
                'My Note.md'
            );
            await importer.writeBuffers(summary, 'My Note.md');
            const expectedPrefix = useAssets ? 'My Note\.assets\/' : '';
            expect(summary.outcomes[0].replacement).toMatch(
                new RegExp(`^!\\[\\[${expectedPrefix}confluence-12345-[0-9a-f]{12}\\.png\\|300\\]\\] <!-- confluence-import-image:[0-9a-f]{16} -->$`)
            );
        }
    });

    test('markdown style emits ![alt](note-relative path) with the identity marker in both modes', async () => {
        const besideApp = makeApp();
        const beside = makeImporter(besideApp, 'markdown');
        const besideSummary = await beside.downloadAll(
            '12345',
            [ref({ filename: 'diagram.png', token: buildImageToken('m', 0), alt: 'My diagram' })],
            'folder/My Note.md'
        );
        await beside.writeBuffers(besideSummary, 'folder/My Note.md');
        expect(besideSummary.outcomes[0].replacement).toMatch(
            /^!\[My diagram\]\(confluence-12345-[0-9a-f]{12}\.png\) <!-- confluence-import-image:[0-9a-f]{16} -->$/
        );

        const assetsApp = makeApp();
        const assets = makeImporter(assetsApp, 'markdown', true);
        const assetsSummary = await assets.downloadAll(
            '12345',
            [ref({ filename: 'diagram.png', token: buildImageToken('m2', 0), alt: 'My diagram' })],
            'folder/My Note.md'
        );
        await assets.writeBuffers(assetsSummary, 'folder/My Note.md');
        const replacement = assetsSummary.outcomes[0].replacement;
        expect(replacement).toMatch(
            /^!\[My diagram\]\(My%20Note\.assets\/confluence-12345-[0-9a-f]{12}\.png\) <!-- confluence-import-image:[0-9a-f]{16} -->$/
        );
        expect(replacement).not.toContain('![[');
    });

    test('markdown style escapes brackets/newlines in alt text (no link injection)', async () => {
        const app = makeApp();
        const importer = makeImporter(app, 'markdown');
        const summary = await importer.downloadAll(
            '12345',
            [ref({ filename: 'diagram.png', token: buildImageToken('mm', 0), alt: 'a](b)\n[c' })],
            'My Note.md'
        );
        await importer.writeBuffers(summary, 'My Note.md');

        const replacement = summary.outcomes[0].replacement;
        expect(replacement).toContain('![a (b)  c](confluence-');
        expect(replacement).not.toContain('\n');
    });

    test('failed downloads never create a folder in either mode', async () => {
        for (const useAssets of [false, true]) {
            const app = makeApp();
            const client = makeClient();
            (client as unknown as { getAttachmentDownloadLinks: jest.Mock })
                .getAttachmentDownloadLinks.mockResolvedValue(new Map());
            const importer = new ImageImporter(app as never, client, mockLogger, {
                useImageAssetFolder: useAssets,
            });
            const summary = await importer.downloadAll(
                '12345',
                [ref({ filename: 'ghost.png', token: buildImageToken(`nf-${useAssets}`, 0) })],
                'folder/My Note.md'
            );
            await importer.writeBuffers(summary, 'folder/My Note.md');

            expect(summary.failed).toBe(1);
            expect(app.vault.createFolder).not.toHaveBeenCalled();
            expect(app.vault.createBinary).not.toHaveBeenCalled();
        }
    });

    test('reuses an existing deterministic file in both modes without writing', async () => {
        for (const useAssets of [false, true]) {
            const app = makeApp();
            const importer = makeImporter(app, 'wikilink', useAssets);
            const first = await importer.downloadAll(
                '12345',
                [ref({ filename: 'diagram.png', token: buildImageToken(`r1-${useAssets}`, 0) })],
                'folder/My Note.md'
            );
            await importer.writeBuffers(first, 'folder/My Note.md');
            const writtenPath = first.createdPaths[0];
            expect(writtenPath).toMatch(useAssets
                ? /^folder\/My Note\.assets\/confluence-12345-/
                : /^folder\/confluence-12345-/);

            (app.vault.createBinary as jest.Mock).mockClear();
            (app.vault.createFolder as jest.Mock).mockClear();

            const second = await importer.downloadAll(
                '12345',
                [ref({ filename: 'diagram.png', token: buildImageToken(`r2-${useAssets}`, 0) })],
                'folder/My Note.md'
            );

            expect(second.reused).toBe(1);
            expect(second.imported).toBe(0);
            expect(app.vault.createBinary).not.toHaveBeenCalled();
            expect(app.vault.createFolder).not.toHaveBeenCalled();
            expect(second.outcomes[0].replacement).toContain(writtenPath);
        }
    });

    test('import does not depend on attachment-path or markdown-link helpers', async () => {
        const app = makeApp();
        expect((app.fileManager as Record<string, unknown>).getAvailablePathForAttachment).toBeUndefined();
        expect((app.fileManager as Record<string, unknown>).generateMarkdownLink).toBeUndefined();

        const importer = makeImporter(app);
        const summary = await importer.downloadAll(
            '12345',
            [ref({ filename: 'diagram.png', token: buildImageToken('h', 0) })],
            'My Note.md'
        );
        await importer.writeBuffers(summary, 'My Note.md');

        expect(summary.imported).toBe(1);
        expect(summary.createdPaths[0]).toMatch(/^confluence-12345-/);
    });

    test('rollback trashes only newly created files (reused files untouched)', async () => {
        const app = makeApp();
        const importer = makeImporter(app);
        const summary = await importer.downloadAll(
            '12345',
            [ref({ filename: 'diagram.png', token: buildImageToken('rb', 0) })],
            'My Note.md'
        );
        await importer.writeBuffers(summary, 'My Note.md');
        const created = summary.createdPaths[0];

        await importer.rollback(summary);
        expect(app.fileManager.trashFile).toHaveBeenCalledTimes(1);
        expect((app.fileManager.trashFile as jest.Mock).mock.calls[0][0].path).toBe(created);
        expect(summary.createdPaths).toEqual([]);
    });

    test('identity marker matches the shared marker builder across styles and modes', async () => {
        const identity = 'attachment:12345:/download/attachments/12345/diagram.png:1';
        for (const style of ['wikilink', 'markdown'] as ImageLinkStyle[]) {
            for (const useAssets of [false, true]) {
                const app = makeApp();
                const importer = makeImporter(app, style, useAssets);
                const summary = await importer.downloadAll(
                    '12345',
                    [ref({ filename: 'diagram.png', token: buildImageToken(`id-${style}-${useAssets}`, 0) })],
                    'My Note.md'
                );
                await importer.writeBuffers(summary, 'My Note.md');
                expect(summary.outcomes[0].replacement).toContain(buildImageMarker(identity));
            }
        }
    });
});
