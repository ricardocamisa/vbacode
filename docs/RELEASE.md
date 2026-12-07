# Release 1.2.0 — quando e como publicar

## Estado

A versão `1.2.0` fecha o lote de performance, funcionalidades e usabilidade:

- Monaco modular e carregado em lazy, com cache de símbolos por módulo;
- pesquisa global, command palette, Welcome screen, atalhos e barra de estado;
- Web Surface v0.2 com split redimensionável, preview com erros capturados e
  execução real de macros com confirmação;
- titlebar sem controlos duplicados, abas com fecho sempre visível e ícones
  superiores corrigidos.

Validação registada: `typecheck`, ESLint, **63 testes** (1 skipped de um teste
manual do Excel), build de produção e validação visual do Welcome, editor,
command palette, Web Surface e sugestão inline aceite com `Tab`.

O pacote local de `1.1.0` tem 104,3 MB e SHA-256
`f1510ff92fd2cbd96e172bf573f845e9d8a1fbfe5b3e3f2300cd3306b14fbec1`. O
instalador de `1.2.0` foi gerado localmente em 2026-12-07:
`dist/vbacode-1.2.0-setup.exe`, 109,5 MB, SHA-256
`939fa313701829fdfc0f7b77128c846d3071c16289c7bbc1d047ecc8242ea425`, estado
`NotSigned`. Serve para teste local; a release oficial deve ser gerada pelo CI,
porque o empacotamento local com `signAndEditExecutable=false` mantém metadados
Electron no `.exe` interno.

## Assinatura: decisão individual

A assinatura será feita como **pessoa singular**. O caminho recomendado é um
certificado **IV/OV individual com cloud HSM**, não um token USB, para permitir
assinatura automática no GitHub Actions. A CA/Browser Forum exige documento de
identidade com fotografia e chave privada em hardware/HSM desde junho de 2023.

Caminho previsto:

1. Escolher a CA (SSL.com eSigner, Certum cloud ou equivalente).
2. Validar identidade individual com documento com fotografia.
3. Emitir o certificado com chave no cloud HSM da CA.
4. Guardar as credenciais num secret do repositório, nunca no código.
5. Passar `CSC_LINK`/`CSC_KEY_PASSWORD` ou o provedor eSigner ao
   `electron-builder` no workflow.

Azure Artifact Signing fica de fora nesta fase: a modalidade individual está
limitada a EUA/Canadá. Sem certificado, o Windows SmartScreen mostra “Editor
desconhecido”; isso reduz conversão, mas não bloqueia a release.

## Quando publicar

Publicar quando estes pontos estiverem fechados:

1. O lote `1.2.0` estiver commitado e revisto.
2. A tag `v1.2.0` for criada a partir desse commit.
3. O workflow `Release` produzir o `.exe` e o `SHA256SUMS.txt` sem falhas.
4. O `.exe` for instalado numa máquina Windows limpa e abrir um `.xlsm` real.

## Como publicar

```powershell
cd C:\Users\Flora Camisa\Downloads\vbacode
npm ci
npm run typecheck
npm run lint
npm test
npm run build:win
git status
git add -A
git commit -m "release: vbacode 1.2.0 — performance, pesquisa global e Web Surface v0.2"
git push origin hardening
git tag -a v1.2.0 -m "vbacode 1.2.0"
git push origin v1.2.0
```

O push da tag dispara `.github/workflows/release.yml`:

- `verify`: `npm ci`, testes, lint e build;
- `release`: `npm run build:win`, checksum SHA-256 e upload para GitHub
  Releases.

Resultado: `https://github.com/ricardocamisa/vbacode/releases/tag/v1.2.0`.

## Ligar no site

Link estável, que não muda a cada versão:

```html
<a class="download" href="https://github.com/ricardocamisa/vbacode/releases/latest">
  Descarregar VBA Code para Windows
</a>
```

Download directo do asset (o nome muda em cada versão):

```html
<a
  class="download"
  href="https://github.com/ricardocamisa/vbacode/releases/latest/download/vbacode-1.2.0-setup.exe"
>
  Descarregar VBA Code 1.2.0 (Windows x64)
</a>
<p>SHA-256: ver <code>SHA256SUMS.txt</code> na release.</p>
```

Criar `ricardocamisa.com/vbacode` com botão Windows x64, requisitos
(Windows 10/11 e Excel para compilar/executar), aviso SmartScreen enquanto não
houver assinatura, checksum, changelog e formulário de feedback. Não alojar o
`.exe` no site nesta fase: o GitHub Releases já dá CDN, histórico e checksums.

## Checklist antes de anunciar

- [ ] Instalar o `.exe` numa máquina Windows limpa.
- [ ] Abrir um `.xlsm` real e gravar sem alterar módulos não editados.
- [ ] Confirmar que o Excel abre o ficheiro depois da gravação.
- [ ] Testar `Run / Compile` com Excel instalado.
- [ ] Confirmar Web Surface: preview, exportação, contrato e execução de macro.
- [ ] Confirmar que a IA só aparece depois de configurar uma chave.
- [ ] Publicar `SHA256SUMS.txt` junto do instalador.
- [ ] Escrever notas de release sem prometer o que não foi testado.

## Roadmap de distribuição

1. **1.2.0** — Windows x64, unsigned, GitHub Releases.
2. **1.2.1** — assinatura Authenticode individual com cloud HSM e auto-update
   opcional.
3. **1.3.x** — macOS assinado/notarizado e Linux AppImage, se houver procura.
4. **2.0** — Pro/licenciamento, se houver procura validada; o core continua
   offline e gratuito.
