# Release 1.1.0 — quando e como publicar

## Estado

A versão `1.1.0` está pronta para uma primeira release pública **Windows x64**:
typecheck, ESLint, 57 testes, build de produção e validação visual da Web Surface
passaram. O instalador local gerado é `dist/vbacode-1.1.0-setup.exe`
(104,3 MB) e tem metadados `VBA Code` / `1.1.0` / `Ricardo Camisa`.

Ainda **não está assinada digitalmente**. O Windows SmartScreen vai mostrar
“Editor desconhecido” até existir um certificado Authenticode. Isso não impede o
download, mas reduz a conversão. A assinatura é o próximo investimento de
distribuição, não um bloqueio da release.

## Quando publicar

Publicar quando estes três pontos estiverem fechados:

1. O commit da release estiver no GitHub (`hardening` ou `main`, conforme o ramo
   que for promovido).
2. A tag `v1.1.0` for criada a partir desse commit.
3. O workflow `Release` tiver produzido o `.exe` e o `SHA256SUMS.txt` sem falhas.

O workflow corre em `windows-latest`, por isso a integridade ASAR e o ícone do
executável são aplicados num ambiente limpo. Localmente, o Windows Defender
pode bloquear a reescrita do `.exe` a meio do empacotamento; nesse caso o
instalador local é gerado com `--config.win.signAndEditExecutable=false` e o
ícone do instalador continua correcto, mas o `.exe` interno pode manter o ícone
genérico. A release oficial deve sair do CI, não desse workaround.

## Como publicar

```powershell
cd C:\Users\Flora Camisa\Downloads\vbacode
git status
git add -A
git commit -m "release: vbacode 1.1.0 — Web Surface, inline intelligence e titlebar nativa"
git push origin hardening
git tag -a v1.1.0 -m "vbacode 1.1.0"
git push origin v1.1.0
```

O push da tag dispara `.github/workflows/release.yml`:

- `verify`: `npm ci`, testes, lint e build;
- `release`: `npm run build:win`, checksum SHA-256 e upload para GitHub Releases.

O resultado fica em
`https://github.com/ricardocamisa/vbacode/releases/tag/v1.1.0`.

## Ligar no site

### Opção 1 — link estável para a release mais recente

```html
<a class="download" href="https://github.com/ricardocamisa/vbacode/releases/latest">
  Descarregar VBA Code para Windows
</a>
```

Vantagem: nunca muda quando a versão sobe. O visitante vê a página de release
com notas, checksum e requisitos.

### Opção 2 — download directo do asset

```html
<a
  class="download"
  href="https://github.com/ricardocamisa/vbacode/releases/latest/download/vbacode-1.1.0-setup.exe"
>
  Descarregar VBA Code 1.1.0 (Windows x64)
</a>
<p>
  SHA-256:
  <code>ver SHA256SUMS.txt na release</code>
</p>
```

O nome do asset inclui a versão. Ao subir para `1.2.0`, o HTML do site tem de
ser atualizado. Para evitar isso, manter a opção 1 ou servir a versão a partir
de uma API/JSON próprio.

### Opção 3 — página de downloads do site

Criar `ricardocamisa.com/vbacode` com:

- botão Windows x64;
- requisitos (Windows 10/11, Excel para compilar/executar VBA);
- aviso SmartScreen enquanto não houver assinatura;
- checksum;
- link para o changelog;
- formulário de feedback/erros.

Não alojar o `.exe` no site nesta primeira fase: o GitHub Releases já dá CDN,
histórico e checksums, e evita duplicar ficheiros de 109 MB.

## Checklist antes de anunciar

- [ ] Instalar o `.exe` numa máquina Windows limpa.
- [ ] Abrir um `.xlsm` real e gravar sem alterar módulos não editados.
- [ ] Confirmar que o Excel abre o ficheiro depois da gravação.
- [ ] Testar `Run / Compile` com Excel instalado.
- [ ] Confirmar a Web Surface: preview, exportação e contrato.
- [ ] Confirmar que a IA só aparece depois de configurar uma chave.
- [ ] Publicar `SHA256SUMS.txt` junto do instalador.
- [ ] Escrever notas de release sem prometer o que não foi testado.

## Roadmap de distribuição

1. **1.1.0** — Windows x64, unsigned, GitHub Releases.
2. **1.1.x** — corrigir feedback, telemetria zero, actualização manual.
3. **1.2.0** — assinatura Authenticode e auto-update opcional.
4. **1.2.x** — macOS assinado/notarizado e Linux AppImage.
5. **2.0** — Pro/licenciamento, se houver procura validada; o core continua
   offline e gratuito.
