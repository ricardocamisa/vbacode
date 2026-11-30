/**
 * Biblioteca offline de snippets e templates VBA.
 *
 * O conteúdo é local e versionado no repositório: não depende de rede, de
 * conta ou de subscrição. Cada entrada tem um identificador estável para que
 * a interface, os testes e futuras importações/exportações possam referi-la.
 */

export type LibraryKind = 'snippet' | 'template'

export interface LibraryEntry {
  id: string
  kind: LibraryKind
  title: string
  summary: string
  category: string
  /** Só se aplica a templates. Snippets são inseridos no módulo activo. */
  moduleKind?: 'module' | 'class'
  /** Nome sugerido para o módulo criado a partir de um template. */
  suggestedName?: string
  tags: string[]
  code: string
}

const errorHandling = `Public Sub Processar()
    On Error GoTo Falha

    ' ... trabalho ...

    Exit Sub
Falha:
    MsgBox "Erro " & Err.Number & ": " & Err.Description, vbCritical, "Processar"
End Sub
`

const rangeLoop = `Public Sub PercorrerIntervalo()
    Dim celula As Range
    Dim ultimaLinha As Long

    ultimaLinha = Planilha1.Cells(Planilha1.Rows.Count, 1).End(xlUp).Row

    For Each celula In Planilha1.Range("A2:A" & ultimaLinha)
        If Len(Trim$(celula.Value)) > 0 Then
            Debug.Print celula.Address, celula.Value
        End If
    Next celula
End Sub
`

const dictionary = `Public Function ContarOcorrencias(origem As Range) As Object
    Dim mapa As Object
    Dim celula As Range
    Dim chave As String

    Set mapa = CreateObject("Scripting.Dictionary")
    mapa.CompareMode = 1 ' TextCompare

    For Each celula In origem
        chave = Trim$(CStr(celula.Value))
        If Len(chave) > 0 Then
            If mapa.Exists(chave) Then
                mapa(chave) = mapa(chave) + 1
            Else
                mapa.Add chave, 1
            End If
        End If
    Next celula

    Set ContarOcorrencias = mapa
End Function
`

const arrayToRange = `Public Sub EscreverMatriz(destino As Range, dados As Variant)
    Dim linhas As Long
    Dim colunas As Long

    linhas = UBound(dados, 1) - LBound(dados, 1) + 1
    colunas = UBound(dados, 2) - LBound(dados, 2) + 1

    destino.Cells(1, 1).Resize(linhas, colunas).Value = dados
End Sub
`

const csvImport = `Public Sub ImportarCsv(caminho As String)
    Dim texto As String
    Dim linhas() As String
    Dim campos() As String
    Dim i As Long
    Dim j As Long

    texto = LerFicheiro(caminho)
    linhas = Split(texto, vbNewLine)

    For i = LBound(linhas) To UBound(linhas)
        If Len(Trim$(linhas(i))) > 0 Then
            campos = Split(linhas(i), ";")
            For j = LBound(campos) To UBound(campos)
                Planilha1.Cells(i + 1, j + 1).Value = campos(j)
            Next j
        End If
    Next i
End Sub

Private Function LerFicheiro(caminho As String) As String
    Dim numero As Integer
    Dim conteudo As String

    numero = FreeFile
    Open caminho For Binary Access Read As #numero
    If LOF(numero) > 0 Then conteudo = Input$(LOF(numero), numero)
    Close #numero
    LerFicheiro = conteudo
End Function
`

const outlookMail = `Public Sub EnviarEmail(destino As String, assunto As String, corpo As String)
    Dim outlook As Object
    Dim mensagem As Object

    Set outlook = CreateObject("Outlook.Application")
    Set mensagem = outlook.CreateItem(0)
    With mensagem
        .To = destino
        .Subject = assunto
        .Body = corpo
        .Display
    End With
End Sub
`

const fileDialog = `Public Function EscolherFicheiro(Optional filtro As String = "Todos os ficheiros (*.*)|*.*") As String
    Dim dialogo As Object

    Set dialogo = Application.FileDialog(3) ' msoFileDialogFilePicker
    With dialogo
        .AllowMultiSelect = False
        .Filters.Clear
        .Filters.Add "Ficheiros", filtro
        If .Show = -1 Then EscolherFicheiro = .SelectedItems(1)
    End With
End Function
`

const sheetGuard = `Public Sub GarantirPlanilha(nome As String) As Worksheet
    Dim folha As Worksheet

    On Error Resume Next
    Set folha = ThisWorkbook.Worksheets(nome)
    On Error GoTo 0

    If folha Is Nothing Then
        Set folha = ThisWorkbook.Worksheets.Add
        folha.Name = nome
    End If

    Set GarantirPlanilha = folha
End Sub
`

const classTemplate = `Option Explicit

Private mValor As Double

Public Property Get Valor() As Double
    Valor = mValor
End Property

Public Property Let Valor(ByVal novo As Double)
    If novo < 0 Then Err.Raise 5, "Valor", "O valor não pode ser negativo."
    mValor = novo
End Property

Public Sub Limpar()
    mValor = 0
End Sub
`

const moduleTemplate = `Option Explicit

' ============================================================
' Módulo: {{NOME}}
' Autor:  {{AUTOR}}
' Data:   {{DATA}}
' Objectivo: descrever o objectivo deste módulo.
' ============================================================

Public Sub Executar()
    On Error GoTo Falha

    ' Ponto de entrada do módulo.

    Exit Sub
Falha:
    MsgBox "Erro " & Err.Number & ": " & Err.Description, vbCritical
End Sub
`

const reportTemplate = `Option Explicit

Public Sub GerarRelatorio()
    Dim folhaDados As Worksheet
    Dim destino As Worksheet
    Dim ultimaLinha As Long

    Set folhaDados = ThisWorkbook.Worksheets("Dados")
    Set destino = GarantirPlanilha("Relatorio")
    ultimaLinha = folhaDados.Cells(folhaDados.Rows.Count, 1).End(xlUp).Row

    destino.Cells.Clear
    destino.Range("A1").Value = "Relatório gerado em " & Format$(Now, "dd/mm/yyyy hh:mm")

    folhaDados.Range("A1:F" & ultimaLinha).Copy destino.Range("A3")
    destino.Range("A3:F" & (ultimaLinha + 2)).AutoFit
End Sub

Private Function GarantirPlanilha(nome As String) As Worksheet
    Dim folha As Worksheet
    On Error Resume Next
    Set folha = ThisWorkbook.Worksheets(nome)
    On Error GoTo 0
    If folha Is Nothing Then
        Set folha = ThisWorkbook.Worksheets.Add
        folha.Name = nome
    End If
    Set GarantirPlanilha = folha
End Function
`

const ribbonCallbacksTemplate = `Option Explicit

' Callbacks invocados pelo customUI. Os nomes têm de coincidir com os
' atributos onAction/getLabel/etc definidos no RibbonX.

Public Sub OnExecutar(control As IRibbonControl)
    MsgBox "Botão " & control.Id & " executado.", vbInformation
End Sub

Public Sub OnAlternar(control As IRibbonControl, pressionado As Boolean)
    Debug.Print control.Id, pressionado
End Sub

Public Sub OnTexto(control As IRibbonControl, texto As String)
    Debug.Print control.Id, texto
End Sub

Public Sub GetEtiqueta(control As IRibbonControl, ByRef devolvido)
    devolvido = "Actualizado " & Format$(Now, "hh:mm:ss")
End Sub
`

export const LIBRARY_ENTRIES: readonly LibraryEntry[] = [
  {
    id: 'snippet:error-handling',
    kind: 'snippet',
    title: 'Tratamento de erros estruturado',
    summary: 'Sub com On Error GoTo, saída limpa e etiqueta de falha.',
    category: 'Fundamentos',
    tags: ['erros', 'sub', 'boas práticas'],
    code: errorHandling
  },
  {
    id: 'snippet:range-loop',
    kind: 'snippet',
    title: 'Percorrer intervalo até à última linha',
    summary: 'Determina a última linha com End(xlUp) e itera células preenchidas.',
    category: 'Intervalos',
    tags: ['range', 'xlUp', 'loop'],
    code: rangeLoop
  },
  {
    id: 'snippet:dictionary-count',
    kind: 'snippet',
    title: 'Contar ocorrências com Dictionary',
    summary: 'Scripting.Dictionary sem referência antecipada, comparação de texto.',
    category: 'Estruturas de dados',
    tags: ['dictionary', 'contagem', 'late binding'],
    code: dictionary
  },
  {
    id: 'snippet:array-to-range',
    kind: 'snippet',
    title: 'Escrever matriz num intervalo',
    summary: 'Resize calculado a partir dos limites do array, uma única escrita.',
    category: 'Desempenho',
    tags: ['array', 'resize', 'desempenho'],
    code: arrayToRange
  },
  {
    id: 'snippet:csv-import',
    kind: 'snippet',
    title: 'Importar CSV delimitado por ponto e vírgula',
    summary: 'Leitura binária do ficheiro e escrita célula a célula.',
    category: 'Ficheiros',
    tags: ['csv', 'ficheiros', 'importação'],
    code: csvImport
  },
  {
    id: 'snippet:outlook-mail',
    kind: 'snippet',
    title: 'Criar email no Outlook',
    summary: 'Automação por late binding, sem referência à biblioteca do Outlook.',
    category: 'Office',
    tags: ['outlook', 'email', 'automação'],
    code: outlookMail
  },
  {
    id: 'snippet:file-dialog',
    kind: 'snippet',
    title: 'Seletor de ficheiro nativo',
    summary: 'Application.FileDialog com filtro configurável e seleção única.',
    category: 'Ficheiros',
    tags: ['filedialog', 'ui', 'ficheiros'],
    code: fileDialog
  },
  {
    id: 'snippet:ensure-sheet',
    kind: 'snippet',
    title: 'Garantir que a folha existe',
    summary: 'Cria a folha apenas quando está ausente; devolve sempre o objecto.',
    category: 'Folhas',
    tags: ['worksheet', 'idempotência'],
    code: sheetGuard
  },
  {
    id: 'template:module-standard',
    kind: 'template',
    title: 'Módulo standard documentado',
    summary: 'Cabeçalho, ponto de entrada e tratamento de erros.',
    category: 'Módulos',
    moduleKind: 'module',
    suggestedName: 'ModuloPrincipal',
    tags: ['módulo', 'template', 'documentação'],
    code: moduleTemplate
  },
  {
    id: 'template:class-basic',
    kind: 'template',
    title: 'Classe com propriedade validada',
    summary: 'Property Get/Let com validação e método de limpeza.',
    category: 'Classes',
    moduleKind: 'class',
    suggestedName: 'ClasseBase',
    tags: ['classe', 'property', 'validação'],
    code: classTemplate
  },
  {
    id: 'template:report',
    kind: 'template',
    title: 'Relatório a partir de dados',
    summary: 'Copia um intervalo para uma folha de relatório e ajusta colunas.',
    category: 'Relatórios',
    moduleKind: 'module',
    suggestedName: 'Relatorio',
    tags: ['relatório', 'worksheet', 'autofit'],
    code: reportTemplate
  },
  {
    id: 'template:ribbon-callbacks',
    kind: 'template',
    title: 'Módulo de callbacks RibbonX',
    summary: 'Assinaturas de botão, toggleButton, editBox e getLabel.',
    category: 'Ribbon',
    moduleKind: 'module',
    suggestedName: 'RibbonCallbacks',
    tags: ['ribbon', 'callbacks', 'ribbonx'],
    code: ribbonCallbacksTemplate
  }
] as const

export function listLibrary(kind?: LibraryKind): LibraryEntry[] {
  return LIBRARY_ENTRIES.filter((entry) => !kind || entry.kind === kind).map((entry) => ({
    ...entry
  }))
}

export function libraryCategories(kind?: LibraryKind): string[] {
  const categories = new Set<string>()
  for (const entry of LIBRARY_ENTRIES) {
    if (!kind || entry.kind === kind) categories.add(entry.category)
  }
  return [...categories].sort((left, right) => left.localeCompare(right, 'pt'))
}

export function findLibraryEntry(id: string): LibraryEntry | undefined {
  const entry = LIBRARY_ENTRIES.find((item) => item.id === id)
  return entry ? { ...entry } : undefined
}

export function searchLibrary(query: string, kind?: LibraryKind): LibraryEntry[] {
  const needle = query.trim().toLocaleLowerCase('pt')
  const pool = listLibrary(kind)
  if (!needle) return pool
  return pool.filter((entry) => {
    const haystack = [entry.title, entry.summary, entry.category, ...entry.tags]
      .join(' ')
      .toLocaleLowerCase('pt')
    return haystack.includes(needle)
  })
}

/**
 * Preenche marcadores simples dos templates sem tocar em texto que o utilizador
 * possa ter escrito. Usado apenas na criação de um módulo novo.
 */
export function applyTemplatePlaceholders(
  code: string,
  values: { nome: string; autor?: string; data?: string }
): string {
  return code
    .replaceAll('{{NOME}}', values.nome)
    .replaceAll('{{AUTOR}}', values.autor ?? '')
    .replaceAll('{{DATA}}', values.data ?? new Date().toLocaleDateString('pt-PT'))
}
