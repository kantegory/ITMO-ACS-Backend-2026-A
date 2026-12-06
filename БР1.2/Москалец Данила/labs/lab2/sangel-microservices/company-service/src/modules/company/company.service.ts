import { Company } from '../../entities/company.entity';
import { Service } from '../../entities/service.entity';
import { AppDataSource } from '../../config/database';
import { CompanyListQuery, CreateCompanyDto, UpdateCompanyDto, CompanyResponse, CompanyDetailResponse } from './company.dto';
import { queueCompanyCreated } from '../../events/company.publisher';
import { DiscountService } from '../discount/discount.service';
import { emptyRating, getOwner, getRatings, Rating } from '../../utils/services-client';

export class CompanyService {
  private companyRepository = AppDataSource.getRepository(Company);
  private serviceRepository = AppDataSource.getRepository(Service);
  private discountService = new DiscountService();

  private toCompanyResponse(company: Company, totalServices: number, rating: Rating): CompanyResponse {
    return {
      id: company.id,
      title: company.title,
      description: company.description,
      logo_url: company.logo_url,
      website: company.website,
      ...rating,
      total_services: totalServices,
      created_at: company.created_at,
    };
  }

  async findAll(query: CompanyListQuery): Promise<[CompanyResponse[], number]> {
    const { page, page_size, search, sort_by, sort_order } = query;
    const direction = sort_order === 'asc' ? 'ASC' : 'DESC';
    const companies = this.companyRepository.createQueryBuilder('company');
    if (search) companies.where('company.title ILIKE :search', { search: `%${search}%` });

    let ratings: Map<number, Rating> | undefined;
    if (sort_by === 'rating') {
      ratings = await getRatings('companies');
      const values = Object.fromEntries([...ratings].map(([id, rating]) => [id, rating.avg_rating]));
      companies.addSelect('(CAST(:ratings AS jsonb) ->> CAST(company.id AS text))::numeric', 'company_rating')
        .setParameter('ratings', JSON.stringify(values))
        .orderBy('company_rating', direction, 'NULLS LAST');
    } else {
      companies.orderBy(`company.${sort_by}`, direction);
    }

    const [pageItems, total] = await companies.addOrderBy('company.id', direction)
      .skip((page - 1) * page_size).take(page_size).getManyAndCount();
    const ids = pageItems.map(({ id }) => id);
    if (!ids.length) return [[], total];

    const [pageRatings, counts] = await Promise.all([
      ratings ?? getRatings('companies', ids),
      this.serviceRepository.createQueryBuilder('service')
        .select('service.company_id', 'id')
        .addSelect('COUNT(*)', 'count')
        .where('service.company_id = ANY(:ids)', { ids })
        .andWhere('service.is_published')
        .groupBy('service.company_id')
        .getRawMany<{ id: number; count: string }>(),
    ]);
    const serviceCounts = new Map(counts.map(({ id, count }) => [id, Number(count)]));
    return [pageItems.map((company) => this.toCompanyResponse(
      company, serviceCounts.get(company.id) ?? 0, pageRatings.get(company.id) ?? emptyRating,
    )), total];
  }

  async findById(id: number): Promise<Company> {
    const company = await this.companyRepository.findOneBy({ id });
    if (!company) throw new Error('Company not found');
    return company;
  }

  async findByUserId(userId: number): Promise<Company | null> {
    return this.companyRepository.findOne({ where: { user_id: userId }, order: { id: 'ASC' } });
  }

  async create(userId: number, dto: CreateCompanyDto): Promise<Company> {
    return AppDataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock($1::bigint)', [userId]);
      if (await manager.existsBy(Company, { user_id: userId })) {
        throw new Error('User already owns a company');
      }
      const company = await manager.save(Company, { ...dto, user_id: userId, owner_event_queued: true });
      await queueCompanyCreated(manager, company);
      return company;
    });
  }

  async update(id: number, userId: number, dto: UpdateCompanyDto, isAdmin: boolean): Promise<Company> {
    const company = await this.findById(id);
    if (company.user_id !== userId && !isAdmin) throw new Error('Forbidden');

    if (Object.keys(dto).length) await this.companyRepository.update(id, dto);
    return this.findById(id);
  }

  async delete(id: number, userId: number, isAdmin: boolean): Promise<void> {
    const company = await this.findById(id);
    if (company.user_id !== userId && !isAdmin) throw new Error('Forbidden');
    await this.companyRepository.delete(id);
  }

  async getCompanyResponse(id: number, afterWrite = false): Promise<CompanyDetailResponse> {
    const company = await this.findById(id);
    const where = { company_id: id, is_published: true };
    const [owner, services, total, ratings] = await Promise.all([
      getOwner(company.user_id).catch((error) => {
        if (!afterWrite) throw error;
        return { id: company.user_id, first_name: '', last_name: '' };
      }),
      this.serviceRepository.find({
        where,
        relations: ['discount', 'service_categories', 'service_categories.category'],
        take: 5,
        order: { created_at: 'DESC', id: 'DESC' },
      }),
      this.serviceRepository.countBy(where),
      getRatings('companies', [id]).catch((error) => {
        if (!afterWrite) throw error;
        return new Map<number, Rating>();
      }),
    ]);
    const serviceRatings = await getRatings('services', services.map((service) => service.id)).catch((error) => {
      if (!afterWrite) throw error;
      return new Map<number, Rating>();
    });
    return {
      ...this.toCompanyResponse(company, total, ratings.get(id) ?? emptyRating),
      owner,
      services_preview: services.map((service) => ({
        id: service.id,
        name: service.name,
        price: Number(service.base_price),
        final_price: this.discountService.calculateFinalPrice(service.base_price, service.discount),
        discount_percentage: service.discount?.isActive() ? service.discount.percentage : null,
        is_published: service.is_published,
        categories: service.service_categories.filter(({ category }) => category.is_published)
          .map(({ category }) => ({ id: category.id, title: category.title })),
        ...(serviceRatings.get(service.id) ?? emptyRating),
      })),
    };
  }
}
