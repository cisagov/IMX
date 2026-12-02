# IMX Helm chart

Notes for installing this chart on different kinds of cluster.

## What you must provide

Some settings have no default, because they are different for every install. Set them in your own values file before installing.

### Image addresses

The chart does not know where your IMX images are stored. Give the address of each one, without the version at the end:

```yaml
client:
  image: registry.example.com/imx/client
server:
  image: registry.example.com/imx/server
py:
  image: registry.example.com/imx/py
```

The version is set separately with `tag`, for example `client.tag`. Change it if your registry holds a different version from the default.

### Hostnames

| Setting | What it is for | Example |
|---|---|---|
| `client.host` | The IMX application | `imx.example.com` |
| `dashboard.host` | OpenSearch Dashboards | `dashboards.example.com` |

Each hostname must already point at your cluster in DNS. The chart does not create DNS records.

## Plain Kubernetes: database disk permissions

On OpenShift, leave `podSecurityContext` empty. OpenShift assigns the user and group for each pod and makes the database's disks writable for it.

On other Kubernetes clusters, the database can fail at startup with a "permission denied" error on its data folder. OpenSearch runs as user 1000, so set `fsGroup` for it:

```yaml
opensearch:
  podSecurityContext:
    fsGroup: 1000
```

Some storage classes do not need this.

## Ingress: upload size and timeouts

The IMX client accepts uploads up to 50 MB and waits up to 600 seconds for the server. An ingress controller in front of it may allow less, in which case large uploads and long requests fail.

For the ingress-nginx controller, raise both limits with annotations:

```yaml
expose:
  type: ingress
  ingress:
    annotations:
      nginx.ingress.kubernetes.io/proxy-body-size: 50m
      nginx.ingress.kubernetes.io/proxy-read-timeout: "600"
```

Other ingress controllers use different annotations for the same limits. Check the documentation for yours.

## Client settings: using your own env.json

The IMX client reads its settings from a file named `env.json`. The chart includes a default one at `config/env.json`, which is used when you do not supply your own.

To use your own file, pass it when installing or upgrading:

```sh
helm install imx <chart> --set-file client.envJson=./my-env.json
```

Your file replaces the default completely. The two are not merged, so your file must contain every setting, not only the ones you want to change. The easiest way to start is to copy the default and edit it:

```sh
helm pull <chart> --untar
cp imx/config/env.json my-env.json
```

Keep `imxServer.url` set to `/api` unless you expose the IMX server at its own address. The client forwards requests under `/api` to the server, so this value works with any hostname.

After changing the file on an existing install, restart the client so it loads the new settings:

```sh
kubectl rollout restart deployment/imx-client
```
