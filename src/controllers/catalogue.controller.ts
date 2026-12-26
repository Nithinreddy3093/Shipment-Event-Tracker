import { NextFunction, Request, Response } from 'express';
import { CatalogueService } from '../services/catalogue.service';
import { UpdateCatalogueInput } from '../validators/catalogue.validator';

export class CatalogueController {
  constructor(private readonly catalogueService: CatalogueService) {}

  list = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await this.catalogueService.listCatalogue();
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const code = String(req.params.code);
      const result = await this.catalogueService.updateCatalogueItem(
        code,
        req.body as UpdateCatalogueInput,
      );
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };
}
