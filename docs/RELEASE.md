# Release 1.3.0 — estado e publicação

## Estado

A versão `1.3.0` fecha o lote de capacidades opcionais, extensibilidade e
integração:

- hub **Extensions** com Features, Developer extensions e Skills;
- Web Surface e GitHub instaláveis, desligados por omissão;
- extensões VBA declarativas (`vbacode-extension.json`), com comandos, snippets
  e templates, exemplo em `examples/hello-vba` e referência em
  [EXTENSIONS](EXTENSIONS.md);
- skills instaláveis com `SKILL.md` e contexto para a IA;
- GitHub Source Control por PAT, com estado do repo, alterações, commit e push;
- inglês por omissão e português opcional; Project Manager e Run & Compile
  traduzidos;
- abas com scroll horizontal em vez de compressão ou scroll vertical.

Validação registada: `typecheck`, ESLint, **63 testes** (1 skipped de um teste
manual do Excel), build de produção e validação visual do hub de Extensions,
instalação de Web Surface/GitHub, Source Control, alternância EN/PT e overflow
das abas.

Limites assumidos nesta release:

- WebView2 nativo dentro do livro Excel não está implementado; a Web Surface
  importa e edita uma pasta web, mas não embebe o controlo Edge.
- GitHub usa PAT; não há OAuth, `git init`, pull, branches ou PRs.
- Extensões são declarativas; não há runtime JavaScript, marketplace ou
  assinatura de extensões.
- Skills alimentam o contexto da IA e não são executadas.
- Web Surface, Ribbon Designer, Project Health e alguns diagnósticos da consola
  ainda têm texto em português.

## Release publicada

`v1.3.0` está em
`https://github.com/ricardocamisa/vbacode/releases/tag/v1.3.0`, com
`vbacode-1.3.0-setup.exe` (109.407.583 bytes) e `SHA256SUMS.txt`.
O SHA-256 do asset publicado é
`af91c71e92e5287104081be1b1be8c5d11908d4792e0c25b30a7526cae85c663`.
O instalador continua `NotSigned` até a assinatura individual estar configurada.

## Pacote local

`dist/vbacode-1.3.0-setup.exe` — 109.543.405 bytes, SHA-256
`07cc408d84b1b0d591dc5bddfa77a90c4589b557799cb7895cf8bd5733eae653`,
estado `NotSigned`. Foi gerado com
`--config.win.signAndEditExecutable=false` porque esta máquina não tem
privilégio para criar os symlinks do `winCodeSign`; serve para teste local. A
release oficial deve ser gerada pelo CI, que empacota com os metadados
correctos.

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

Sem certificado, o Windows SmartScreen mostra “Editor desconhecido”; isso reduz
conversão, mas não bloqueia a release.

## Antes de publicar

1. Confirmar `package.json` e `package-lock.json` em `1.3.0`.
2. `npm ci`, `npm run typecheck`, `npm run lint`, `npm test` e
   `npm run build:win`.
3. Instalar o `.exe` numa máquina Windows limpa, abrir um `.xlsm` real, gravar
   e confirmar que o Excel abre o resultado.
4. Confirmar `Run / Compile`, Web Surface, Source Control e a IA.
5. Gerar `dist/SHA256SUMS.txt` com o SHA-256 do instalador.
6. Criar a tag `v1.3.0` a partir do commit revisto.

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
git commit -m "release: vbacode 1.3.0 — optional features, extensions and GitHub"
git push origin hardening
git tag -a v1.3.0 -m "vbacode 1.3.0"
git push origin v1.3.0
```

O push da tag dispara `.github/workflows/release.yml`:

- `verify`: `npm ci`, testes, lint e build;
- `release`: `npm run build:win`, checksum SHA-256 e upload para GitHub
  Releases.

Resultado: `https://github.com/ricardocamisa/vbacode/releases/tag/v1.3.0`.

## Ligar no site

Link estável, que não muda a cada versão:

```html
<a class="download" href="https://github.com/ricardocamisa/vbacode/releases/latest">
  Descarregar VBA Code para Windows
</a>
```

Download directo do asset:

```html
<a
  class="download"
  href="https://github.com/ricardocamisa/vbacode/releases/latest/download/vbacode-1.3.0-setup.exe"
>
  Descarregar VBA Code 1.3.0 (Windows x64)
</a>
<p>SHA-256: ver <code>SHA256SUMS.txt</code> na release.</p>
```

Criar `ricardocamisa.com/vbacode` com botão Windows x64, requisitos
(Windows 10/11 e Excel para compilar/executar), aviso SmartScreen enquanto não
houver assinatura, checksum, changelog e formulário de feedback. Não alojar o
`.exe` no site nesta fase: o GitHub Releases já dá CDN, histórico e checksums.

## Roadmap de distribuição

1. **1.3.0** — Windows x64, unsigned, GitHub Releases.
2. **1.3.1** — assinatura Authenticode individual com cloud HSM e auto-update
   opcional.
3. **1.4.x** — WebView2 host opcional e runtime de extensões, se houver procura.
4. **2.0** — Pro/licenciamento, se houver procura validada; o core continua
   offline e gratuito.
