# IMX Helm chart

Notes for installing this chart on different kinds of cluster.

## Plain Kubernetes: database disk permissions

On OpenShift, leave `podSecurityContext` empty. OpenShift assigns the user and group for each pod and makes the database's disks writable for it.

On other Kubernetes clusters, the database can fail at startup with a "permission denied" error on its data folder. Elasticsearch and OpenSearch both run as user 1000, so set `fsGroup` for the database you use:

```yaml
elastic:
  podSecurityContext:
    fsGroup: 1000
```

For OpenSearch, set the same value under `opensearch` instead of `elastic`. Some storage classes do not need this.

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
