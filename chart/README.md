# IMX Helm chart

Notes for installing this chart on different kinds of cluster.

## What you must provide

Some settings have no default, because they are different for every install. Set them in your own values file before installing.

### Image addresses

The chart provides default images for the IMX client and server. You can override these with your own image addresses, without the version at the end:

```yaml
client:
  image: registry.example.com/imx/client
server:
  image: registry.example.com/imx/server
```

The version is set separately with `tag`, for example `client.tag` or `server.tag`. Change it if your registry holds a different version from the default.

### Hostnames

| Setting          | What it is for                           | Example                  |
| ---------------- | ---------------------------------------- | ------------------------ |
| `client.host`    | The IMX application                      | `imx.example.com`        |
| `dashboard.host` | OpenSearch Dashboards, unless turned off | `dashboards.example.com` |

Each hostname must already point at your cluster in DNS. The chart does not create DNS records.

### Database

IMX requires either OpenSearch or Elasticsearch. You can use the services provided by this chart or an external service.

#### OpenSearch

By default, the chart installs OpenSearch.

To use the built-in OpenSearch:

```yaml
server:
  database: opensearch
opensearch:
  enabled: true
```

To use an external OpenSearch:

```yaml
server:
  database: opensearch
opensearch:
  enabled: false
  url: http://external-opensearch:9200/
  user: my-user
# The password must be set in `secrets.opensearchPassword`
```

#### Elasticsearch

To use the built-in Elasticsearch:

```yaml
server:
  database: elasticsearch
elastic:
  enabled: true
```

To use an external Elasticsearch:

```yaml
server:
  database: elasticsearch
elastic:
  enabled: false
  url: http://external-elasticsearch:9200/
  user: my-user
# The password must be set in `secrets.elasticPassword`
```

### OpenSearch Dashboards (optional)

If you are using OpenSearch, you can also install OpenSearch Dashboards to provide a web interface for looking at the database. It is installed by default, and reachable at `dashboard.host`.

With the default settings it has no login, so anyone who can reach that hostname can read and change the database. If you do not need it, turn it off:

```yaml
dashboard:
  enabled: false
```

When it is off, you do not need to set `dashboard.host`.

## Service type

Each part of IMX has a Kubernetes Service, which is how the other parts find it inside the cluster. `serviceType` sets the type for all of them except the database.

| `serviceType`        | What it does                                                          |
| -------------------- | --------------------------------------------------------------------- |
| `NodePort` (default) | Reachable inside the cluster, and also on a port opened on every node |
| `ClusterIP`          | Reachable only inside the cluster                                     |

```yaml
serviceType: ClusterIP
```

`ClusterIP` is enough when IMX is reached through an OpenShift Route, and with most ingress controllers. A few ingress controllers need `NodePort`. Check the documentation for yours.

The database Service is always `ClusterIP`.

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

## Server settings: using your own config.json

The IMX server reads its settings from a file named `config.json`. The chart includes a default one at `config/config.json`, which is used when you do not supply your own.

To use your own file, pass it when installing or upgrading:

```sh
helm install imx <chart> --set-file server.configJson=./my-config.json
```

Your file replaces the default completely. The two are not merged, so your file must contain every setting, not only the ones you want to change. The easiest way to start is to copy the default and edit it:

```sh
helm pull <chart> --untar
cp imx/config/config.json my-config.json
```

After changing the file on an existing install, restart the server so it loads the new settings:

```sh
kubectl rollout restart deployment/imx-server
```
