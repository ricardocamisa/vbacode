# Runtime VBE

O vbacode usa o VBE real do Microsoft Excel para compilar e executar macros. A ponte é opcional, só existe no Windows e nunca é usada para gravar automaticamente o livro.

## Fluxo

1. O utilizador abre `View → Run / Compile…` (ou `F5`).
2. O diálogo consulta o Excel e lista procedimentos públicos sem parâmetros de módulos standard/documento.
3. Antes de compilar ou executar, o projecto é guardado no disco. A execução lê sempre o ficheiro guardado, nunca uma versão apenas em memória.
4. O processo principal escreve um pedido JSON num diretório temporário privado e lança `powershell.exe` com um runner gerado no momento.
5. O runner abre uma instância invisível do Excel, desactiva alertas, abre o livro e:
   - **Compile**: obtém o VBE por `InvokeMember` e executa o comando nativo `Compile VBAProject` (ID 578).
   - **Run**: chama `Application.Run("'Livro.xlsm'!Modulo.Macro")`.
6. O livro é fechado com `SaveChanges=False`; o Excel é encerrado e a instância é libertada.
7. O resultado (código, mensagem, componentes quando disponíveis e duração) regressa ao renderer e é escrito na consola `Output`.

## Timeouts e diálogos

O Excel e o VBE podem abrir caixas modais (`MsgBox`, `InputBox`, erros de compilação, palavra-passe do projecto). A ponte não tenta fechar essas janelas: termina o processo ao fim de 45 s (compilação) ou 60 s (execução). Para isso, o runner escreve o PID da instância de Excel criada e o processo principal usa `taskkill /PID <pid> /T /F`; nunca mata outros Excel abertos pelo utilizador.

A análise local bloqueia a compilação/execução quando encontra erros de severidade `error`, reduzindo a probabilidade de um diálogo modal de compilação.

## Segurança

- O renderer não recebe acesso a COM nem pode indicar um caminho arbitrário: o processo principal usa apenas o projecto activo.
- O nome da macro é validado por regex (`Modulo.Macro`, até 64 caracteres).
- O pedido é transmitido por ficheiro JSON, não por interpolação de shell.
- O runner usa `-NoProfile -NonInteractive -ExecutionPolicy Bypass`, com BOM UTF-8 para o Windows PowerShell 5.1 ler correctamente acentos e caminhos.
- O livro é aberto com `DisplayAlerts=False` e `AutomationSecurity=1`; macros podem executar código arbitrário, por isso a acção é sempre explícita do utilizador.
- Alterações feitas pela macro são descartadas no fim, salvo se a própria macro chamar `Save`.

## Limites conhecidos

- A lista de macros exclui procedimentos privados, membros de classe/formulário e procedimentos com parâmetros. Execução com argumentos exige uma UI dedicada, ainda não implementada.
- Um erro de compilação ou `MsgBox` bloqueia até ao timeout; o utilizador deve corrigir o código e repetir.
- O Excel demora 14–30 s a arrancar com alguns suplementos. A verificação de disponibilidade é cacheada, mas cada compilação/execução cria uma instância nova; um runner persistente é a próxima optimização.
- `Application.Run` não substitui um debugger: breakpoints, `Immediate Window`, `Locals` e step-over continuam a ser feitos no VBE do Excel.

## Validação

Executada neste ambiente (Windows, Excel 16.0):

| Operação                          | Resultado                                     | Duração                              |
| --------------------------------- | --------------------------------------------- | ------------------------------------ |
| Estado do Excel/VBE               | `EXCEL_OK`, Excel 16.0                        | primeira chamada ~28 s; cache depois |
| Compile do `sample.xlsm`          | `VBE_COMPILED`                                | 29,1 s (inclui arranque do Excel)    |
| `OutrasFuncoes.AddFormulas`       | `VBE_RUN_OK`                                  | 23,8 s (inclui arranque do Excel)    |
| Compile pela UI (`Run & Compile`) | “Projecto compilado no VBE do Excel”          | 27,5 s                               |
| Macro pela UI                     | `OutrasFuncoes.AddFormulas` executada         | 24,9 s                               |
| Lista de macros                   | 2 macros reais, sem nomes truncados           | consulta imediata após o probe       |
| Formulários `Login`/`Main`        | título e dimensões lidos; streams preservados | testes de integração                 |

O teste de compilação com erro sintáctico confirmou o comportamento perigoso do comando nativo: o VBE abre um diálogo modal e não regressa. Por isso a UI bloqueia compilação quando o analisador local já detecta erros e o processo tem timeout.
