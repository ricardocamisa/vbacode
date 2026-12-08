# VBACODE extensions and skills

The optional-capabilities hub is opened from the **Extensions** icon in the activity bar. It has three tabs:

- **Features**: install/uninstall Web Surface and GitHub source control.
- **Developer extensions**: install declarative VBA extensions.
- **Skills**: install instruction packs used by the AI assistant.

Nothing in this layer executes arbitrary JavaScript in the editor process. The v1 API is deliberately declarative so a shared extension folder cannot silently become a remote-code-execution path.

## Developer extension layout

A folder must contain `vbacode-extension.json` at its root:

```text
my-extension/
  vbacode-extension.json
  README.md
  assets/...
```

Install it with **Extensions → Developer extensions → Install extension folder**. VBACODE copies the folder into the application data directory, validates the manifest, and records enabled/disabled state. Installing a second version replaces the first only after confirmation.

### Manifest v1

```json
{
  "id": "my-extension",
  "name": "My Extension",
  "version": "1.0.0",
  "publisher": "Example",
  "description": "What this extension contributes.",
  "apiVersion": "1",
  "contributes": {
    "commands": [
      {
        "id": "insert-header",
        "title": "Insert file header",
        "description": "Adds a standard header at the cursor.",
        "action": { "type": "insertText", "text": "Attribute VB_Name = \"...\"" }
      }
    ],
    "snippets": [
      {
        "id": "safe-loop",
        "name": "Safe array loop",
        "code": "Dim i As Long\nFor i = LBound(items) To UBound(items)\nNext i"
      }
    ],
    "templates": [
      {
        "id": "service-class",
        "title": "Service class",
        "kind": "class",
        "suggestedName": "Service",
        "code": "Option Explicit"
      }
    ]
  }
}
```

Supported actions:

| Action | Fields | Effect |
| --- | --- | --- |
| `insertText` | `text` | Inserts text at the current cursor, or creates a module if no editor is open. |
| `createModule` | `name`, `kind` (`module` or `class`), `code` | Creates a new module from code. |
| `runMacro` | `macro` | Runs an existing public parameterless macro through the real VBE runner, with the same confirmation/save semantics as the Run dialog. |

Commands, snippets and templates appear in the Command Palette while the extension is enabled. Disabling an extension removes its contributions immediately.

### Limits and validation

- Extension ID: 3–64 characters, letters/digits/`.`/`-`/`_`.
- Folder: maximum 10 MB, 200 files, depth 5.
- No symbolic links. `node_modules`, `.git`, `dist` and `out` are skipped.
- `apiVersion` must be `"1"`.
- Unknown action types are rejected at install time and never reach the renderer.
- The extension folder is copied; the original folder is not modified.

The example at `examples/hello-vba/` is a complete minimal extension.

## Skills

A skill is a folder containing `SKILL.md`:

```text
my-skill/
  SKILL.md
  references/...
```

`SKILL.md` may start with YAML frontmatter:

```markdown
---
name: VBA review
description: Review VBA for Option Explicit, error handling and Hungarian notation.
---

# Instructions
...
```

Install with **Extensions → Skills → Install skill folder**. Enabled skills are read from disk and appended to the AI context (up to 30,000 characters) on the next request. They are never executed as code. Installing a skill with the same derived ID asks before replacement.

## Optional features

- **Web Surface** is off by default. Install it to restore the Web Surface activity icon. It imports a local HTML/CSS/JS folder, previews it in a sandboxed iframe, and exposes the files to the AI as context. Removing the feature hides the view but does not delete the imported folder or any project data.
- **GitHub** is off by default. Install it to enable the Source Control activity icon. Tokens are stored by the main process using OS encryption when available and are never exposed to the renderer.

The **Skills** switch controls whether enabled skills are added to AI context. The Skills manager remains available so packs can be installed, reviewed and removed.
