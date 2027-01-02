# Activar la actualización diaria

Hasta completar estos pasos, la app funciona igual que antes.
**Nunca pegues estas claves en el código ni en un chat:** van solo en Vercel y GitHub.

## 1. Base de datos (Vercel)
En el proyecto de Vercel: **Storage → Create Database → Neon** y conectala al proyecto.
Revisá el plan y el precio antes de confirmar. Vercel agrega sola la variable `DATABASE_URL`.

## 2. Clave de la app
En PowerShell, este comando crea una clave y la deja copiada:

```powershell
node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))" | clip
```

Guardala en un lugar seguro: tiene que ser **la misma** en Vercel y en GitHub.

## 3. Variables en Vercel (Settings → Environment Variables)
| Nombre | Valor |
|---|---|
| `CLAVE_APP` | la clave del paso 2 |
| `ML_CUENTAS` | los ID de usuario de tus cuentas de ML, separados por coma |

Si no sabés un ID, conectá esa cuenta en el paso 6: la app muestra el número que falta agregar.
`ML_CLIENT_ID` y `ML_CLIENT_SECRET` ya están cargadas.

## 4. Secretos en GitHub (Settings → Secrets and variables → Actions → New repository secret)
Los mismos valores que en Vercel: `DATABASE_URL` y `CLAVE_APP`.
Las claves de Mercado Libre no hacen falta: la conexión la renueva la página.

## 5. Publicar
Pasar esta rama a `main`. GitHub solo corre tareas programadas que estén en `main`.
Si cambiás variables en Vercel después de publicar, hacé **Redeploy** para que las tome.

## 6. Conectar las dos cuentas
1. Entrá a la app y conectá la cuenta principal (hay que volver a hacerlo una vez).
2. Abrí una ventana de incógnito, entrá a la app y conectá la secundaria.

## 7. Primera prueba
En GitHub: **Actions → Actualización diaria → Run workflow**. Al terminar, el resumen aparece en Inicio.
Después corre sola: un intento por hora de 0:17 a 7:17 (hora argentina). El primero que sale bien hace el trabajo. GitHub puede atrasarse varias horas.
