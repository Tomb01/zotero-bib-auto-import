import { getPref } from "../utils/prefs";

export function registerPrefsScripts(win: Window) {
  const container = win.document.getElementById("collectionPaths-container") as HTMLTableElement;
  const addBtn = win.document.getElementById("collectionPaths-add");
  const removeBtn = win.document.getElementById("collectionPaths-remove");

  let mapping: Record<string, string> = JSON.parse(
    getPref("collectionPaths")
  );
  //console.error(Zotero.Prefs.get("extensions.autobibimport.collectionPaths"))
  //let mapping = {test: "test"}

  function renderTable() {
    //container!.textContent = ""; // clear
    container.querySelector("tbody").innerHTML = ""

    for (const [collection, path] of Object.entries(mapping)) {
      const row = container.insertRow(); // Add new row at the end
      writeRow(row, collection, path)
    }
  }

  function writeRow(row, collection, path) {
    const collectionCell = row.insertCell(); // First column
    const collectionInput = win.document.createElement("input");
    collectionInput.type = "text";
    collectionInput.value = String(collection); // <-- value appears inside input
    collectionInput.id = `input-${collection}`;
    collectionCell.appendChild(collectionInput);

    const pathCell = row.insertCell(); // First column
    const pathInput = win.document.createElement("input");
    pathInput.type = "text";
    pathInput.value = String(path); // <-- value appears inside input
    pathInput.id = `input-${collection}-path`;
    pathCell.appendChild(pathInput);
  }

  function saveTable() {
    const newMapping: Record<string, string> = {};
    container!.childNodes.forEach((row: any) => {
      const file = row.fileInput.value.trim();
      const col = row.collectionInput.value.trim();
      if (file) newMapping[file] = col;
    });
    mapping = newMapping;
    Zotero.Prefs.set(
      "extensions.autobibimport.collectionPaths",
      JSON.stringify(mapping),
      true
    );
  }

  addBtn?.addEventListener("command", () => {
    const row = container.insertRow(); // Add new row at the end
    writeRow(row, "", "")
  });

  removeBtn?.addEventListener("command", () => {
    if (container!.lastChild) {
      container!.removeChild(container!.lastChild);
      saveTable();
    }
  });

  container!.addEventListener("change", saveTable);
  renderTable();
}
