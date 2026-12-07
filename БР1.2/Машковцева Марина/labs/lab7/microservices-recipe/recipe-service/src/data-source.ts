import "reflect-metadata";
import { DataSource } from "typeorm";
import { Recipe } from "./models/Recipe";
import { Step } from "./models/Step";

export const AppDataSource = new DataSource({
    type: "postgres",
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 5432),
    username: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || "recipe_db",
    synchronize: true,
    logging: false,
    entities: [Recipe, Step],
});
