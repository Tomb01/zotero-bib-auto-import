// src/modules/bibSync.ts
// It will read a configured .bib path and import the entries via the BibTeX import translator.
//
// Preference key used: extensions.zotero.bibautoimport.bibPath
// Default path: ~/zotero-library.bib

import { getPref } from "../utils/prefs";

const BIBTEX_TRANSLATOR_ID = "9cb70025-a888-4a29-a210-93ec52da40d4"; // BibTeX import translator (common GUID in examples)

export async function importBib(): Promise<void> {

  let mapping: Record<string, string> = JSON.parse(
    getPref("collectionPaths")
  );

  for (const [collection, path] of Object.entries(mapping)) {
    // load bib data from path to collection
    

  }

}
export default importBib;
