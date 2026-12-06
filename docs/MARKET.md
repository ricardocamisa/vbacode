# Estratégia de mercado — vbacode vs Ribdim e Websheet

Este documento define uma estratégia agressiva, mas verificável. Não assume
paridade total com o Ribdim nem com o Websheet e não apresenta funcionalidades
futuras como se já existissem.

## 1. O que o Ribdim já é

O Ribdim posiciona-se como editor VBA com RibbonX integrado: designer visual,
callbacks automáticos, exportação `.xlsm`/`.xlam`, IntelliSense, IA Pro,
integração com Cursor/VS Code/Windsurf e outros editores, snippets, templates,
gestor de projectos e cursos. É uma aplicação Tauri 2 + React 19, com plano
gratuito limitado a três exportações por dia e plano Pro pago.

A versão instalada (2.4.0) vai mais longe do que a página de funcionalidades
sugere: inclui `Excel Apps BETA`, `Catalog`, `Sign In`, hosts WebView2
(`RibdimAppHost-packed.xll`/`RibdimAppHost64-packed.xll`) e um scaffold C# com
`Ribbon.cs`, `Panel.cs`, `PanelView.cs`, `Bridge` e `SheetEvents`. Ou seja,
também gera **aplicações Excel com Ribbon e painéis WebView2**, não apenas
módulos VBA.

Fontes: [site PT](https://www.ribdim.com/pt/),
[funcionalidades](https://www.ribdim.com/en/features) e
[lançamento](https://www.ribdim.com/en/blog/ribdim-launch).

## 1.1. O que o Websheet é

O Websheet (1.2.2) segue outra tese: colocar **HTML/CSS/JS dentro do Excel**
através de WebView2 num UserForm, sem ActiveX, sem registo COM e sem
administrador, entregue como um único `.xlsm`. Tem bridge API, hot reload e
comandos `xl new`, `xl dev`, `xl test`, `xl ship` e `xl pack`; o wizard observado
pede nome, local e backend de dados (Excel, Access, Supabase, Outro).

É um **framework de apps HTML dentro do Excel**, não um editor VBA externo.
Ribdim e Websheet competem, portanto, pelo mesmo comprador de “quero uma app
dentro do Excel”, com modelos diferentes: Ribdim constrói a casca Ribbon +
WebView2; Websheet constrói o conteúdo HTML e entrega o livro.

Consequência estratégica: **não vale a pena entrar numa corrida de “mais
features” nem copiar o modelo app builder**. O Ribdim está mais maduro no
designer e na distribuição; o Websheet tem uma proposta de embed muito clara.
O `vbacode` deve atacar uma necessidade diferente e mais defensável.

## 2. A tese

> O Ribdim vende conveniência para criar VBA. O `vbacode` vende confiança
> verificável de que o ficheiro continua válido depois de cada alteração.

Essa tese é sustentada por algo que já existe no produto:

- escrita atómica com verificação pós-escrita;
- preservação byte a byte dos módulos não editados;
- backups e restauro;
- análise estática à escala do projecto;
- relatório **Project Health** exportável, com score, designers de formulário,
  assinatura, backups, avisos e disponibilidade do runtime VBE;
- núcleo offline, sem conta nem servidor;
- cobertura multi-Office no motor, com validação real em Excel `.xlsm`.

É uma posição menos “sexy”, mas muito mais difícil de copiar do que um botão
de exportação.

## 3. Matriz honesta

| Dimensão                  | Ribdim                                | vbacode                                                                      | Leitura                |
| ------------------------- | ------------------------------------- | ---------------------------------------------------------------------------- | ---------------------- |
| Designer Ribbon           | Maduro, com menus e mais controlos    | Separadores, grupos, botões, toggle, editBox, drag-and-drop                  | Ribdim lidera          |
| Formulários `.frm`/`.frx` | Designer visual                       | Metadados lidos; designer binário preservado byte a byte, ainda não editável | Lacuna do vbacode      |
| Execução/compilação VBE   | Não documentada publicamente          | Compilação e `Application.Run` reais no Excel, com timeout                   | Diferencial do vbacode |
| Project Health            | Não observado na UI instalada         | Relatório com score, avisos, formulários e exportação `.md`                  | Diferencial do vbacode |
| App builder / WebView2    | Sim (`Excel Apps BETA`, hosts `.xll`) | Não copia o modelo; oferece **Web Surface** com contrato e preview isolado | Fatia diferente        |
| Abrir em app externa      | `Open in App`                         | `Abrir no Excel` na janela Projecto                                          | Paridade               |
| Wizard de projecto        | `New Project` com scaffold            | Abrir `.xlsm`/`.xlam`; sem wizard                                            | Lacuna menor           |
| Callbacks automáticos     | Sim                                   | Sim, só para callbacks em falta                                              | Paridade parcial       |
| Exportação `.xlam`        | Sim                                   | Sim, conversão de pacote `.xlsm` validada no Excel                           | Paridade               |
| Snippets/templates        | Sim, com bibliotecas                  | 12 entradas offline                                                          | Paridade inicial       |
| IA integrada              | Assistente no editor                  | BYOK opcional, sem dependência                                               | Modelos diferentes     |
| Editores externos         | Cursor/VS Code/Windsurf               | Não                                                                          | Lacuna                 |
| Integridade do ficheiro   | Não documentada publicamente          | Escrita atómica, verificação, backups                                        | Diferencial do vbacode |
| Análise de projecto       | IntelliSense e assistência            | Analyzer próprio, multi-módulo                                               | Diferencial discreto   |
| Offline / privacidade     | Aplicação nativa; IA Pro              | Núcleo 100% offline; IA opcional                                             | Diferencial            |
| Preço                     | Free limitado + Pro                   | Core gratuito; Pro por definir                                               | Oportunidade           |

A tabela é deliberadamente conservadora: o que não foi testado não é
apresentado como vantagem.

O **Websheet** não entra nesta matriz porque joga outro jogo: entrega uma app
HTML dentro de um `.xlsm`, com bridge e hot reload, e não um editor VBA. O
`vbacode` não deve competir nesse eixo; deve conseguir abrir e verificar o
resultado que o Websheet produz, sem o substituir.

### 3.1 Web Surface — a fatia própria

A resposta do `vbacode` ao WebView2 não é um “app builder” nem um host `.xll`.
É uma **surface de autoria e contrato** dentro do editor:

- HTML/CSS/JS versionados com o projecto, editados no mesmo layout;
- preview isolado e offline, sem servidor, conta ou telemetria;
- contrato explícito `vbacode.cell` / `vbacode.run` / `vbacode.toast`;
- o preview nunca simula uma execução como se fosse real: devolve
  `host: 'preview'` e diz que a execução pertence ao Excel;
- exportação do HTML para entregar a qualquer host, incluindo um futuro
  WebView2, sem ficar refém do formato de um fornecedor.

Isto ocupa o espaço entre “editor VBA” e “app builder” sem diluir o DNA:
o `vbacode` continua a ser o sítio onde o ficheiro é aberto, alterado,
verificado e executado; a surface é uma camada adicional, não a fundação.

## 4. Público-alvo

1. **Consultores e freelancers VBA** que entregam ficheiros a clientes e não
   podem arriscar corrupção ou perda de módulos.
2. **Equipas financeiras e operacionais** com modelos `.xlsm` críticos,
   ficheiros antigos e versionamento manual.
3. **Formação e escolas** que precisam de ambiente offline, em salas sem
   internet estável e com licenças previsíveis.
4. **Mercados lusófonos** (Portugal, Brasil, Angola, Moçambique, Cabo Verde):
   interface e documentação em português, sensibilidade a preço e a internet
   limitada.
5. **Empresas com restrições de dados**: não podem enviar código para uma
   cloud de IA.

## 5. Cunha de entrada

Quatro ofertas de aquisição, por ordem de custo:

1. **Verificador de integridade gratuito.** Arrastar um `.xlsm`, comparar o
   antes/depois e obter um relatório de módulos, atributos e alterações. É
   útil sozinho, gera confiança e não exige editar nada.
2. **Migração sem perda.** Abrir um projecto que já tem Ribbon externo,
   mostrar o que é suportado e o que será preservado, e nunca reescrever o
   `customUI` sem intenção explícita. Isto rouba o argumento de “o meu Ribbon
   vai partir-se”.
3. **Editor + Ribbon com verificação.** A combinação central: criar ou editar
   o Ribbon e ver o resultado aberto no Excel, com prova visual e
   possibilidade de reverter.
4. **Pacote para equipas.** Perfis de projecto, backups geridos, política de
   IA desligada por omissão, exportação de relatórios de auditoria.

## 6. Posicionamento e mensagem

Mensagem principal:

> **Edite VBA sem medo de partir o ficheiro.** O `vbacode` verifica cada
> gravação, preserva o que não tocou e funciona offline.

Mensagens de apoio:

- “O teu Ribbon existente não é substituído em silêncio.”
- “Cada gravação tem backup e verificação; cada módulo intocado fica
  byte a byte igual.”
- “A IA é opcional. O editor não pára se ela faltar.”
- “Português, Windows antigo e Office 32-bit continuam a ser cidadãos de
  primeira classe.”

Evitar: “somos melhores que o Ribdim”, “temos tudo o que eles têm” ou
“substitui o VBE”. Nenhuma dessas frases é defensável hoje.

## 7. Oferta e preço

Proposta, ainda não implementada como facturação:

- **Core gratuito, sem quota de exportação.** O editor, o motor e o Ribbon
  básico ficam gratuitos. Isto ataca directamente o limite de três
  exportações/dia do plano gratuito do Ribdim e cria adopção sem atrito.
- **Pro individual** (preço a testar entre €9–€15/mês ou €79–€119 pagamento
  único de lançamento): designer Ribbon completo, exportação `.xlam`,
  biblioteca alargada, relatórios de integridade, actualizações.
- **Equipa** (por seat, mínimo 5): perfis, backups centralizados, política de
  IA, trilho de auditoria. O comprador aqui não é o programador; é o gestor
  de risco.
- **Educação**: licença de sala offline, sem contas por aluno.

Regra: o Core não pode ser desactivado por servidor. Se a promessa é offline,
o licenciamento não pode contradizê-la.

## 8. Plano de 90 dias

**Dias 0–30 — prova e arma**

- Publicar um corpus de ficheiros reais e um relatório “antes/depois” com
  hashes por módulo.
- Fechar a lacuna `.xlam` com validação no Excel.
- Criar o verificador de integridade como ferramenta autónoma.
- Escrever três estudos de caso: modelo financeiro, ficheiro legado `.xls`,
  Ribbon externo preservado.
- Corrigir o designer para menus/dropdowns e controlos dinâmicos.

**Dias 31–60 — distribuição**

- Site em português com comparação honesta e preços.
- Instalador Windows assinado, versão portátil e canal de actualização.
- Vídeos curtos: “abrir um ficheiro com Ribbon externo”, “verificar uma
  gravação”, “criar um separador em 60 segundos”.
- Parcerias com consultoras VBA e formadores; licenças de avaliação de 30
  dias para clientes deles.
- Presença em comunidades: Excel/VBA, Reddit, LinkedIn, fóruns lusófonos.
  Conteúdo técnico, não anúncios genéricos.

**Dias 61–90 — conversão e retenção**

- Programa de early adopters com preço fundador e acesso directo ao roadmap.
- Migração assistida de projectos Ribdim: abrir, inventariar, preservar.
- Relatório mensal de integridade para equipas (módulos alterados, backups,
  falhas de verificação).
- Medir activação, retenção e taxa de conversão do Core para Pro.

## 9. Tácticas agressivas, mas limpas

- **Project Health como prova de compra.** Abrir o ficheiro do cliente e mostrar
  um relatório de saúde antes de tocar no código. É a demonstração mais curta
  do argumento “confiança verificável”, e já existe no produto.
- **Comparação pública e verificável.** Tabela de funcionalidades com data,
  versão e ficheiro de teste. Nada de benchmarks inventados.
- **“Traga o seu ficheiro mais assustador.”** Campanha para abrir ficheiros
  antigos e devolver um relatório de integridade gratuito. É aquisição e
  prova ao mesmo tempo.
- **Preço de posse vs subscrição.** O público VBA tem aversão a rendas
  mensais; oferecer pagamento único de lançamento é uma cunha real.
- **Canal de formação.** Formadores precisam de instalar em salas sem
  internet; licença de sala é mais fácil de vender do que seats individuais.
- **Não desvalorizar o Ribdim.** Reconhecer o que ele faz bem aumenta a
  credibilidade da comparação e evita uma guerra de features perdida.

## 10. Barreira defensável

O que o Ribdim teria de copiar para igualar o `vbacode`:

1. motor MS-OVBA próprio com preservação byte a byte;
2. verificação pós-escrita e backups com restauro validado;
3. análise multi-módulo local;
4. política de Ribbon externo preservado;
5. compilação/execução VBE com isolamento por processo e timeout;
6. núcleo offline sem quota de servidor.

Uma cópia de features é rápida; uma mudança de arquitectura de confiança é
lenta. É aí que o `vbacode` deve investir.

## 11. Riscos

- **Prometer paridade antes de a ter.** Mata a credibilidade. Este documento
  e o README devem continuar a distinguir “implementado” de “planeado”.
- **Licenciamento apresentado como segurança.** O Core offline não pode
  depender de um servidor que o utilizador não controla.
- **Complexidade do designer.** Menus e controlos dinâmicos são mais
  difíceis do que botões; não os anunciar até haver teste no Excel.
- **Office antigo.** A validação actual é Excel 16 x86. Word/PowerPoint e
  versões antigas precisam de uma matriz de testes antes de serem vendidos
  como suportados.

## 12. Métricas

- Downloads do instalador e activação em 7 dias.
- Percentagem de sessões que abrem um ficheiro real e gravam com sucesso.
- Número de Ribbons externos abertos sem alteração destrutiva.
- Tempo até ao primeiro separador Ribbon visível no Excel.
- Conversão Core → Pro e retenção a 90 dias.
- Taxa de falhas de verificação pós-escrita (deve ser zero; qualquer caso é
  um incidente técnico, não um argumento de marketing).
