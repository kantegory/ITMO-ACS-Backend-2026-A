import path from "node:path";
import { Router } from "express";
import swaggerUi from "swagger-ui-express";

const specification = path.resolve(__dirname, "../openapi.yaml");

export const swagger = Router();

swagger.get("/openapi.yaml", (_request, response) => {
    response.type("application/yaml").sendFile(specification);
});

swagger.use(
    swaggerUi.serve,
    swaggerUi.setup(undefined, {
        customSiteTitle: "Rent API",
        swaggerOptions: {
            url: "./openapi.yaml",
            validatorUrl: null,
        },
    })
);