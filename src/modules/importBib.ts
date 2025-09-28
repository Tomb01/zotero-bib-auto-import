// src/modules/bibSync.ts
// It will read a configured .bib path and import the entries via the BibTeX import translator.
//
// Preference key used: extensions.zotero.bibautoimport.bibPath
// Default path: ~/zotero-library.bib

import { getPref } from "../utils/prefs";
const { console } = ChromeUtils.importESModule(
  "resource://gre/modules/Console.sys.mjs",
);

const BIBTEX_TRANSLATOR_ID = "9cb70025-a888-4a29-a210-93ec52da40d4"; // BibTeX import translator (common GUID in examples)

export async function importBib(): Promise<void> {
  let mapping: Record<string, string> = JSON.parse(getPref("collectionPaths"));

  for (let [collection, path] of Object.entries(mapping)) {
    // load bib data from path to collection
    if (Zotero.isWin) {
      path = path.replace(/\//g, "\\");
    }
    console.log("autobibimport: Start import of " + path + " as " + collection);
    bib2Collection(path, collection);
  }
}

/**
 * Import a BibTeX file into Zotero as a collection.
 * If a collection with the given name already exists (anywhere in the library),
 * clear its content (remove items from that collection), else create it.
 * PDF files named in the BibTeX 'file' field are linked, not stored/copied.
 *
 * @param bibFilePath Absolute local path to the .bib file
 * @param collectionName Name of the target collection
 * @returns The Zulero.Collection object (new or existing) or null if failure
 */
async function bib2Collection(
  bibFilePath: string,
  collectionName: string,
): Promise<Zotero.Collection | null> {
  try {
    // Wait for schema if needed
    await Zotero.Schema.schemaUpdatePromise;

    const libraryID = Zotero.Libraries.userLibraryID;

    // 1. Find an existing collection with that name, anywhere in the library:
    let targetCollection: Zotero.Collection | null = null;

    // Get all top-level collections
    const topCollections = await Zotero.Collections.getByLibrary(libraryID);

    for (const coll of topCollections) {
      if (coll.name === collectionName) {
        targetCollection = coll;
        break;
      }
      // Search recursively in subcollections
      const found = await findCollectionByNameRecursive(coll, collectionName);
      if (found) {
        targetCollection = found;
        break;
      }
    }

    // 2. If found, clear its membership; else create new
    if (!targetCollection) {
      // Create new collection
      const newColl = new Zotero.Collection();
      //newColl.libraryID = libraryID;
      newColl.name = collectionName;
      await newColl.saveTx();
      targetCollection = newColl;
    }

    // 3. Import the BibTeX file
    //const bibtexID = await getBibtexTranslatorID();
    const translator = new Zotero.Translate.Import();
    translator.setTranslator("ca65189f-8815-4afe-8c8b-8c7c15f0edca");
    console.log("BibTex translator loaded");
    //console.log(translator);
    /*let translators = await Zotero.Translators.getAll(); // or another API call
    for (const tr of translators) {
      if (tr.translatorType == 3)
        console.log(tr.translatorID, tr.label, tr.translatorType);
    }*/
    let content = await Zotero.File.getContentsAsync(`file:///${bibFilePath}`);

    if (!content) {
      throw new Error(`Failed to read file: ${bibFilePath}`);
    }

    const basefolder = bibFilePath.replace(/\/[^\/]+$/, "");
    // content is the string containing the BibTeX entries
    content = content.replace(/file\s*=\s*\{(.+?)\}/g, (match, p1) => {
      // Handle both absolute and relative paths:
      // Only prepend basefolder if the path is relative (doesn't start with drive letter or slash)
      const isAbsolute = /^[a-zA-Z]:|^\//.test(p1);
      const newPath = isAbsolute ? p1 : `${basefolder}/${p1}`;
      return `xattachbib = {file:///${newPath}}`;
    });

    translator.setString(content);

    const importedItems: Array<Zotero.Item> = await translator.translate();

    await importedItems.map(async (item) => {
      const tag = `autoimportbib${bibFilePath}`;
      const citeKey = item.getExtraField("citationKey");
      const search = new Zotero.Search();
      search.addCondition("extra", "contains", citeKey);
      search.addCondition("tag", "contains", tag);
      const attachpath = extractXAttachBib(item.getField("extra")) as string;

      const itemIDs = await search.search(); // returns array of itemIDs
      if (itemIDs.length > 0) {
        // replace
        const items: Zotero.Item[] = [];

        let prev_item;
        let find = false;
        for (const id of itemIDs) {
          const currentItem = await Zotero.Items.getAsync(id);
          if (item && !find) {
            prev_item = currentItem;
            find = true;
          } else {
            await currentItem.eraseTx();
          }
        }
        if (!prev_item) {
          throw new Error("Invalid item");
        }
        //console.log(x.attachmentPath);
        //console.log(x.getExtraField("tex.file"));
        prev_item.addToCollection(targetCollection.libraryID);
        prev_item.addTag(tag);
        let attachment = prev_item.getAttachments();
        for (const att of attachment) {
          const attItem = await Zotero.Items.getAsync(att);
          await attItem.relinkAttachmentFile(attachpath);
          await attItem.saveTx();
        }
        //prev_item.relinkAttachmentFile(x.attachmentPath);

        await item.eraseTx();
        await prev_item.saveTx();
        console.log("Replace " + citeKey);
      } else {
        // add new
        item.addTag(tag, 0);

        //new link
        const link = new Zotero.Item("attachment");
        link.attachmentLinkMode = Zotero.Attachments.LINK_MODE_LINKED_FILE;
        link.parentItemID = item.id;
        link.setField("title", "PDF file");
        link.attachmentContentType = "application/pdf";
        link.attachmentPath = attachpath;
        await link.saveTx();

        console.log("Add " + citeKey);
        item.addToCollection(targetCollection.libraryID);
        await item.saveTx().catch((err) => console.log(err));
      }
    });

    console.log("Import complete");

    return targetCollection;
  } catch (error) {
    //Zotero.Items.erase(impo)
    console.log(`Error in importBibtexAsCollection: ${error}`);
    return null;
  }
}

/**
 * Extracts the tex.xattachbib value from a string
 * @param text The input text (e.g., BibTeX or metadata)
 * @returns The extracted file path, or null if not found
 */
function extractXAttachBib(text: string): string | null {
  const match = text.match(/tex\.xattachbib:\s*(.+)/);
  return match ? match[1].trim() : null;
}

/**
 * Recursively search subcollections of `collection` to find one whose name equals `name`.
 * @param collection The parent collection to search under
 * @param name The name to look for
 * @returns The collection if found, else null
 */
async function findCollectionByNameRecursive(
  collection: Zotero.Collection,
  name: string,
): Promise<Zotero.Collection | null> {
  const childCollections = await collection.getChildCollections();
  for (const child of childCollections) {
    if (child.name === name) {
      return child;
    }
    const deeper = await findCollectionByNameRecursive(child, name);
    if (deeper) return deeper;
  }
  return null;
}

/**
 * Parse the 'file' field of a BibTeX-imported item to find PDF paths.
 * Example field might look like:
 *   "path/to/file.pdf:PDF; another/path/other.pdf:PDF"
 * @param fileField The raw content of the file field
 * @returns Array of file paths (strings) ending in .pdf
 */
function parseFileFieldForPdfPaths(fileField: string): string[] {
  const paths: string[] = [];
  const entries = fileField.split(/;\s*/);
  for (const entry of entries) {
    const part = entry.split(":")[0];
    if (part && part.trim().toLowerCase().endsWith(".pdf")) {
      paths.push(part.trim());
    }
  }
  return paths;
}

/**
 * Find the BibTeX import translator and return its ID
 */
/*async function getBibtexTranslatorID() {
  // Get all translators available for import
  const translators = await Zotero.Translators.getAllForType("import");

  // Look for BibTeX (case-insensitive match on label)
  translators.map(t => console.log(t.label + " " + t.translatorID))
  const bibtex = translators.find(t => 
    t.label.toLowerCase().includes("bibtex") && !bibtex.label.includes("Better")
  );

  if (!bibtex) {
    throw new Error("BibTeX translator not found");
  }

  // Log for debugging
  console.log(`Found BibTeX translator: ${bibtex.label}, id: ${bibtex.translatorID}`);

  return bibtex.translatorID;
}*/

/**
 * Convert all copied attachments of a single Zotero item into linked files
 * @param item Zotero.Item to process
 */
async function copytoLink(item: Zotero.Item) {
  await Zotero.DB.executeTransaction(async () => {
    const attachmentIDs = await item.getAttachments(); // returns number[]

    for (const attID of attachmentIDs) {
      const att = await Zotero.Items.getAsync(attID);
      if (!att) continue;

      // Skip if already a linked attachment
      if (att.attachmentLinkMode === Zotero.Attachments.LINK_MODE_LINK)
        continue;

      // Get absolute path of the copied file
      const file = Zotero.Attachments.getStorageDirectory(item);
      const absolutePath = file.path;
      if (!absolutePath) continue;
      //console.log(absolutePath);

      // Remove the copied attachment
      await att.erase();

      // Create a new linked attachment
      const link = new Zotero.Item("attachment");
      //link.itemType = "attachment";
      //link.ite = att.title;
      link.parentItemID = item.id;
      link.attachmentLinkMode = Zotero.Attachments.LINK_MODE_LINKED_FILE;
      link.attachmentPath = item.get;
      //link.contentType = att.contentType;

      await link.save();
    }
  });
}

export default bib2Collection;
