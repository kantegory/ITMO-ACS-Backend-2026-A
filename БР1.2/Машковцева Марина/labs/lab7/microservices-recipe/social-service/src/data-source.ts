import "reflect-metadata";
import { DataSource } from "typeorm";
import { Like } from "./models/Like";
import { Comment } from "./models/Comment";
import { SavedRecipe } from "./models/SavedRecipe";
import { Subscription } from "./models/Subscription";
import { User } from "./models/User";

export const AppDataSource = new DataSource({
    type: "postgres",
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 5432),
    username: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || "social_db",
    synchronize: true,
    logging: false,
    entities: [Like, Comment, SavedRecipe, Subscription, User],
});
