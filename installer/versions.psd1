# The exact versions HHESMS-Setup.exe installs, each with the checksum its publisher lists for that
# file. installer/build.ps1 downloads Node.js and Caddy (to bundle them) and checks them against
# these; Install-HHESMS.ps1 checks the MongoDB installers the same way (bundled next to the setup,
# or downloaded during setup), and also that they carry MongoDB's valid digital signature.
#
# To move to a newer version: change the version, file, address and checksum together - from the
# publisher's own checksum list (named for each below) - then build and test the setup on a spare
# PC before using it on the server. MongoDB: stay on the same major version (8.0.x); moving to a new
# one is a separate, step-by-step upgrade (PRODUCTION.md 1.7).
@{
  # nodejs.org/dist/v<version>/SHASUMS256.txt
  Node = @{
    Version = '24.21.0'
    File    = 'node-v24.21.0-win-x64.zip'
    Url     = 'https://nodejs.org/dist/v24.21.0/node-v24.21.0-win-x64.zip'
    Sha256  = '158f7685b44de51f6c0df1d153526cbcd3e1bc739a8dfc607721cef75de9e541'
    Folder  = 'node-v24.21.0-win-x64'
  }

  # github.com/caddyserver/caddy/releases - caddy_<version>_checksums.txt (SHA-512)
  Caddy = @{
    Version = '2.11.7'
    File    = 'caddy_2.11.7_windows_amd64.zip'
    Url     = 'https://github.com/caddyserver/caddy/releases/download/v2.11.7/caddy_2.11.7_windows_amd64.zip'
    Sha512  = 'c308154504e53755958ffc62d8a2657ab17eefd6dd25c45dbb2c3d93d29519971f77ca652f7d0f2bcb7f980b9ba3822478865e29969d0272d7613550a43152b1'
  }

  # fastdl.mongodb.org - <installer>.sha256 next to each download (about 780 MB)
  MongoDB = @{
    Version = '8.0.32'
    File    = 'mongodb-windows-x86_64-8.0.32-signed.msi'
    Url     = 'https://fastdl.mongodb.org/windows/mongodb-windows-x86_64-8.0.32-signed.msi'
    Sha256  = 'ace0c2669eb3cf9e6edaab66dbf5fbb966bdaff9548a47249698e3b59be9292c'
  }

  # downloads.mongodb.org/tools/db/release.json - mongodump / mongorestore, for backups
  MongoTools = @{
    Version = '100.19.1'
    File    = 'mongodb-database-tools-windows-x86_64-100.19.1.msi'
    Url     = 'https://fastdl.mongodb.org/tools/db/mongodb-database-tools-windows-x86_64-100.19.1.msi'
    Sha256  = '70a3cb0e7fc7d6a2954f04fc47737005c96258a0fbaaff48d763bb1ee14725a4'
  }
}
