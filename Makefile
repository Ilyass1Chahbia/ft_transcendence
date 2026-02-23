COMPOSE_DEV = docker-compose -f docker-compose.yml
NAME = transcendence_dev

# Colors
GREEN = \033[0;32m
RESET = \033[0m

# Rules
all: dev

# 1. New SSL rule to generate certificates
ssl:
	@echo "$(GREEN)Generating SSL certificates...$(RESET)"
	@mkdir -p nginx/ssl
	@openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
		-keyout nginx/ssl/transcendence.key \
		-out nginx/ssl/transcendence.crt \
		-subj "/C=MA/ST=Khouribga/L=Khouribga/O=1337/CN=localhost"

# 2. Update dev to depend on ssl
dev: ssl
	@echo "$(GREEN)Starting Transcendence in Development Mode...$(RESET)"
	$(COMPOSE_DEV) up --build

stop:
	@echo "$(GREEN)Stopping containers...$(RESET)"
	$(COMPOSE_DEV) stop

down:
	@echo "$(GREEN)Removing containers...$(RESET)"
	$(COMPOSE_DEV) down

# 3. Update clean to also remove generated certificates
clean:
	@echo "$(GREEN)Cleaning up Docker system and certificates...$(RESET)"
	$(COMPOSE_DEV) down --rmi all --volumes --remove-orphans
	rm -rf nginx/ssl

fclean:	clean
	docker system prune -af --volumes

logs:
	$(COMPOSE_DEV) logs -f

ps:
	$(COMPOSE_DEV) ps

.PHONY: all dev ssl stop down clean logs ps