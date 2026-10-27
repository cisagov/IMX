from fastapi import FastAPI

from endpoints import (
    alerts,
    bundles,
    config,
    health,
    logger,
    misp_stix,
    stix_identify,
    stix_one,
    submissions,
    taxii,
    test,
    user,
    virus_total,
)


def setup_endpoints(app: FastAPI) -> None:
    app.include_router(alerts.router)
    app.include_router(bundles.router)
    app.include_router(config.router)
    app.include_router(health.router)
    app.include_router(logger.router)
    app.include_router(misp_stix.router)
    app.include_router(stix_identify.router)
    app.include_router(stix_one.router)
    app.include_router(submissions.router)
    app.include_router(taxii.router)
    app.include_router(test.router)
    app.include_router(user.router)
    app.include_router(virus_total.router)
