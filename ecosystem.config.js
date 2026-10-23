// pm2 start ecosystem.config.js  ->  "deniav-web" adiyla calisir, cokerse yeniden acilir.
module.exports = {
  apps: [{
    name: 'deniav-web',
    script: 'server.js',
    cwd: __dirname,
    instances: 1,
    autorestart: true,
    max_memory_restart: '300M',
    out_file: 'data/logs/out.log',
    error_file: 'data/logs/error.log',
    time: true,
  }],
};
