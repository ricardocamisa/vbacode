import type { Monaco } from '@monaco-editor/react'

export const VBA_KEYWORDS = [
  'AddressOf', 'Alias', 'And', 'Any', 'As', 'Attribute', 'Binary', 'Boolean', 'ByRef', 'ByVal', 'Byte', 'Case', 'Call', 'Case', 'CBool', 'CByte', 'CCur', 'CDate', 'CDbl', 'CDec', 'CInt', 'CLng', 'CSng', 'CStr', 'CVar', 'Class', 'Compare', 'Const', 'Currency', 'Date', 'Declare', 'DefBool', 'DefByte', 'DefCur', 'DefDate', 'DefDbl', 'DefDec', 'DefInt', 'DefLng', 'DefObj', 'DefSng', 'DefStr', 'DefVar', 'Dim', 'Do', 'Double', 'Each', 'Else', 'ElseIf', 'End', 'Enum', 'Eqv', 'Erase', 'Error', 'Event', 'Exit', 'Explicit', 'False', 'For', 'Friend', 'Function', 'Get', 'GoSub', 'GoTo', 'If', 'Imp', 'Implements', 'In', 'Integer', 'Is', 'LBound', 'Let', 'Lib', 'Like', 'Line', 'Long', 'Loop', 'LSet', 'Me', 'Mod', 'Module', 'Name', 'New', 'Next', 'Not', 'Nothing', 'Object', 'On', 'Open', 'Option', 'Optional', 'Or', 'ParamArray', 'Preserve', 'Private', 'Property', 'Public', 'RaiseEvent', 'ReDim', 'Rem', 'Resume', 'Return', 'RSet', 'Select', 'Set', 'Single', 'Static', 'Step', 'Stop', 'String', 'Sub', 'Then', 'To', 'True', 'Type', 'TypeOf', 'UBound', 'Until', 'Variant', 'Wend', 'While', 'With', 'WithEvents', 'Xor'
]

export const EXCEL_BUILTIN = [
  'Application', 'Workbook', 'Worksheet', 'Range', 'Cells', 'Columns', 'Rows', 'Selection', 'ActiveCell', 'ActiveSheet', 'ActiveWorkbook', 'ThisWorkbook', 'Sheets', 'Charts', 'Workbooks', 'Windows', 'Names', 'Name', 'Value', 'Text', 'Count', 'Address', 'Offset', 'Resize', 'End', 'Clear', 'Delete', 'Copy', 'Paste', 'Select', 'Activate', 'MsgBox', 'InputBox', 'Debug', 'Print'
]

export const VBA_SNIPPETS = [
  {
    label: 'sub',
    documentation: 'Cria uma nova Subroutine',
    insertText: 'Public Sub ${1:ProcedureName}()\n\t${0}\nEnd Sub'
  },
  {
    label: 'func',
    documentation: 'Cria uma nova Function',
    insertText: 'Public Function ${1:FunctionName}(${2:params}) As ${3:Variant}\n\t${1} = ${0}\nEnd Function'
  },
  {
    label: 'ife',
    documentation: 'Estrutura If...Then...Else',
    insertText: 'If ${1:condition} Then\n\t${2}\nElse\n\t${0}\nEnd If'
  },
  {
    label: 'for',
    documentation: 'Ciclo For...Next',
    insertText: 'For ${1:i} = ${2:1} To ${3:10}\n\t${0}\nNext ${1}'
  },
  {
    label: 'foreach',
    documentation: 'Ciclo For Each...Next',
    insertText: 'For Each ${1:item} In ${2:collection}\n\t${0}\nNext ${1}'
  },
  {
    label: 'select',
    documentation: 'Estrutura Select Case',
    insertText: 'Select Case ${1:variable}\n\tCase ${2:value}\n\t\t${0}\n\tCase Else\n\t\t\nEnd Select'
  },
  {
    label: 'with',
    documentation: 'Bloco With',
    insertText: 'With ${1:object}\n\t.${0}\nEnd With'
  },
  {
    label: 'error',
    documentation: 'Tratamento de erros On Error',
    insertText: 'On Error GoTo ${1:ErrorHandler}\n\t${0}\n\tExit Sub\n\n${1}:\n\tMsgBox Err.Description, vbCritical, "Error " & Err.Number'
  }
]

export const RIBBON_SNIPPETS = [
  {
    label: 'button',
    documentation: 'Novo botão no Ribbon',
    insertText: '<button id="${1:btnID}" label="${2:Label}" imageMso="${3:HappyFace}" onAction="${4:MacroName}" />'
  },
  {
    label: 'group',
    documentation: 'Novo grupo no Ribbon',
    insertText: '<group id="${1:grpID}" label="${2:Group Label}">\n\t${0}\n</group>'
  },
  {
    label: 'tab',
    documentation: 'Nova aba no Ribbon',
    insertText: '<tab id="${1:tabID}" label="${2:Tab Label}">\n\t${0}\n</tab>'
  }
]

export function setupVbaLanguage(monaco: Monaco) {
  // Register VBA Language if not exists
  if (!monaco.languages.getLanguages().some(lang => lang.id === 'vba')) {
    monaco.languages.register({ id: 'vba' })
  }

  // Tokenizer (Enhanced)
  monaco.languages.setMonarchTokensProvider('vba', {
    ignoreCase: true,
    keywords: VBA_KEYWORDS,
    builtin: EXCEL_BUILTIN,
    tokenizer: {
      root: [
        [/[a-zA-Z_]\w*/, {
          cases: {
            '@keywords': 'keyword',
            '@builtin': 'type.identifier',
            '@default': 'identifier'
          }
        }],
        [/[{}()\[\]]/, '@brackets'],
        [/[<>!=\+\-\*\/\^&]/, 'operator'],
        [/\d+/, 'number'],
        [/"/, { token: 'string.quote', bracket: '@open', next: '@string' }],
        [/'/, 'comment', '@comment'],
      ],
      comment: [
        [/.*$/, 'comment', '@pop'],
      ],
      string: [
        [/[^\\"]+/, 'string'],
        [/"/, { token: 'string.quote', bracket: '@close', next: '@pop' }]
      ],
    },
  })

  // Language Configuration (Folding, Brackets)
  monaco.languages.setLanguageConfiguration('vba', {
    comments: {
      lineComment: "'",
    },
    brackets: [
      ['(', ')'],
      ['[', ']'],
    ],
    autoClosingPairs: [
      { open: '"', close: '"' },
      { open: '(', close: ')' },
      { open: '[', close: ']' },
    ],
    folding: {
      markers: {
        start: new RegExp('^\\s*(Public|Private|Friend|Static)?\\s*(Sub|Function|Property|Type|Enum|With)\\b', 'i'),
        end: new RegExp('^\\s*End\\s+(Sub|Function|Property|Type|Enum|With)\\b', 'i')
      }
    }
  })

  // Completion Item Provider (IntelliSense)
  monaco.languages.registerCompletionItemProvider('vba', {
    provideCompletionItems: (model, position) => {
      const word = model.getWordUntilPosition(position)
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn
      }

      const suggestions: any[] = [
        ...VBA_KEYWORDS.map(k => ({
          label: k,
          kind: monaco.languages.CompletionItemKind.Keyword,
          insertText: k,
          range
        })),
        ...EXCEL_BUILTIN.map(b => ({
          label: b,
          kind: monaco.languages.CompletionItemKind.Class,
          insertText: b,
          range
        })),
        ...VBA_SNIPPETS.map(s => ({
          label: s.label,
          kind: monaco.languages.CompletionItemKind.Snippet,
          documentation: s.documentation,
          insertText: s.insertText,
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          range
        }))
      ]

      return { suggestions }
    }
  })

  // RibbonX Completion
  monaco.languages.registerCompletionItemProvider('xml', {
    provideCompletionItems: (model, position) => {
      const word = model.getWordUntilPosition(position)
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: word.startColumn,
        endColumn: word.endColumn
      }

      const suggestions = RIBBON_SNIPPETS.map(s => ({
        label: s.label,
        kind: monaco.languages.CompletionItemKind.Snippet,
        documentation: s.documentation,
        insertText: s.insertText,
        insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
        range
      }))

      return { suggestions }
    }
  })
}

// Simple Diagnostic Provider
export function updateDiagnostics(model: any, monaco: Monaco) {
  const content = model.getValue()
  const lines = content.split('\n')
  const markers: any[] = []

  // Check for common errors
  // 1. Mismatched Sub/End Sub
  let openSubs = 0
  lines.forEach((line: string, i: number) => {
    const trimmed = line.trim().toLowerCase()
    if (trimmed.startsWith('sub ') || trimmed.includes(' public sub ') || trimmed.includes(' private sub ')) {
      openSubs++
    }
    if (trimmed === 'end sub') {
      openSubs--
      if (openSubs < 0) {
        markers.push({
          severity: monaco.MarkerSeverity.Error,
          message: "'End Sub' without corresponding 'Sub'",
          startLineNumber: i + 1,
          startColumn: 1,
          endLineNumber: i + 1,
          endColumn: line.length + 1
        })
        openSubs = 0
      }
    }
  })

  // 2. Option Explicit check
  if (!content.toLowerCase().includes('option explicit')) {
    markers.push({
      severity: monaco.MarkerSeverity.Warning,
      message: "Missing 'Option Explicit'. It's highly recommended to use it to avoid variable errors.",
      startLineNumber: 1,
      startColumn: 1,
      endLineNumber: 1,
      endColumn: 1
    })
  }

  monaco.editor.setModelMarkers(model, 'vba-linter', markers)
}
