/**
 * Configuración dinámica sobre app.json.
 *
 * En las versiones para instalar (perfiles "preview" y "production" de EAS) se
 * quita el permiso de INTERNET en Android: el sistema no deja que la app se
 * conecte a nada. La versión de desarrollo sí lo necesita para hablar con la
 * computadora mientras se programa.
 */
module.exports = ({ config }) => {
  const perfil = process.env.EAS_BUILD_PROFILE;
  const sinInternet = process.env.APP_SIN_INTERNET === '1' || perfil === 'preview' || perfil === 'production';
  if (sinInternet) {
    config.android = {
      ...config.android,
      blockedPermissions: [...(config.android?.blockedPermissions ?? []), 'android.permission.INTERNET'],
    };
  }
  return config;
};
