# Motor de vídeo

[MoneyPrinterTurbo](https://github.com/harry0703/MoneyPrinterTurbo), licença MIT, (c) 2024 Harry.
O arquivo LICENSE original vai junto na imagem e o crédito aparece na tela Vídeos.
Versão fixada: `dc8c82c7e6dd0c7c8b1c938ee36e83254861acb1`.

## No EasyPanel
1. Novo serviço no mesmo projeto do Hagoth, apontando para este repositório, pasta `motor-video`, Dockerfile.
2. Variáveis: `MOTOR_VIDEO_KEY` (gere com `openssl rand -hex 32`) e `PIXABAY_API_KEY` (grátis em pixabay.com/api/docs).
3. **Não criar domínio público.** O Hagoth acessa pela rede interna, porta 8080.
4. Volume em `/motor/storage`. Mínimo recomendado pelo projeto: 4 núcleos e 4 GB de RAM.

## Variáveis novas no Hagoth
| Variável | Valor |
|---|---|
| ANTHROPIC_API_KEY | chave da Claude (com saldo) |
| PIXABAY_API_KEY | fotos reais dos posts; sem ela, a imagem sai do Pollinations com marca d'água |
| CLAUDE_MODEL | opcional, padrão `claude-sonnet-5-6` |
| MOTOR_VIDEO_URL | endereço interno do motor, ex. http://hagoth_motor:8080 |
| MOTOR_VIDEO_KEY | a mesma chave do motor |
| UPLOAD_POST_KEY | chave do upload-post.com |
| APP_URL | https://hagoth.antum.com.br |

Ordem: 1) migração `20261226180000_videos_e_publicacoes.sql`; 2) motor; 3) variáveis; 4) deploy do Hagoth.

## Voltar atrás
Reimplantar a versão anterior do Hagoth. A migração só acrescenta tabelas, com uma exceção:
ela fecha a leitura pública de `posts_gerados`, que não deve ser reaberta.

## Antes de vender a clientes
As vozes padrão usam o Edge TTS, que não é um serviço contratado. Para uso comercial, trocar por voz com contrato (o motor aceita Azure e ElevenLabs).
